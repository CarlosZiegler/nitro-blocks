/// Metal source for every effect. It is compiled once per process, off the main thread, so the
/// package needs no Metal build step. The AGSL twin lives in `EffectShaders.kt`; keep the two in
/// step. Every fragment returns premultiplied color.
///
/// The uniform block is 36 floats, in this order (see `EffectCanvasView.packUniforms`):
/// four RGBA colors, then size (px), time (s), scale (px per pt), strength, extent, radius (px),
/// line (px), inset (px), level, stage, count, head, tail, dark, rtl (1 when the layout runs right to left),
/// and four frequency bands (low, lowMid, highMid, high).
enum EffectShaders {
  static let source = """
    #include <metal_stdlib>
    using namespace metal;

    struct U {
      float4 c0; float4 c1; float4 c2; float4 c3;
      float2 res; float time; float scale;
      float strength; float extent; float radius; float line;
      float inset; float level; float stage; float count;
      float head; float tail; float dark; float rtl;
      float4 bands;
    };

    struct VOut { float4 position [[position]]; };

    vertex VOut effect_vertex(uint id [[vertex_id]]) {
      float2 p = float2((id << 1) & 2, id & 2);
      VOut out;
      out.position = float4(p * 2.0 - 1.0, 0.0, 1.0);
      return out;
    }

    static float sq(float x) { return x * x; }

    static float hash21(float2 p) {
      p = fract(p * float2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    static float vnoise(float2 p) {
      float2 i = floor(p);
      float2 f = fract(p);
      float2 fade = f * f * (3.0 - 2.0 * f);
      float a = hash21(i);
      float b = hash21(i + float2(1.0, 0.0));
      float c = hash21(i + float2(0.0, 1.0));
      float d = hash21(i + float2(1.0, 1.0));
      return mix(mix(a, b, fade.x), mix(c, d, fade.x), fade.y);
    }

    static float fbm(float2 p) {
      float v = 0.0;
      float a = 0.5;
      for (int i = 0; i < 3; i++) {
        v += a * vnoise(p);
        p = p * 2.03 + float2(1.7, 9.2);
        a *= 0.5;
      }
      return v;
    }

    // Smooth isotropic 2D gradient noise for liquid reflections (no grid artifacts).
    static float2 grad_dir(float2 cell) {
      float3 p3 = fract(float3(cell.x, cell.y, cell.x) * float3(0.1031, 0.1030, 0.0973));
      p3 += dot(p3, p3.yzx + 33.33);
      float ang = fract((p3.x + p3.y) * p3.z) * 6.2831853;
      return float2(cos(ang), sin(ang));
    }

    static float gnoise(float2 p) {
      float2 i = floor(p);
      float2 f = fract(p);
      float2 fade = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
      float a = dot(grad_dir(i), f);
      float b = dot(grad_dir(i + float2(1.0, 0.0)), f - float2(1.0, 0.0));
      float c = dot(grad_dir(i + float2(0.0, 1.0)), f - float2(0.0, 1.0));
      float d = dot(grad_dir(i + float2(1.0, 1.0)), f - float2(1.0, 1.0));
      return mix(mix(a, b, fade.x), mix(c, d, fade.x), fade.y);
    }

    // Multi-ribbon studio reflection profile for polished liquid chrome (0 = deep trough, 1 = softbox highlight).
    static float chrome_band(float phase, float edge_blur) {
      float s = fract(phase);
      float bw = max(edge_blur, 0.008);
      float v = 0.06;
      // Primary softbox highlight
      v = mix(v, 1.0, smoothstep(0.0, bw * 1.4, s));
      v = mix(v, 0.05, smoothstep(0.17 - bw, 0.17 + bw, s));
      // Secondary crisp silver ribbon
      v = mix(v, 0.90, smoothstep(0.30 - bw, 0.30 + bw, s));
      // Thin dark specular crease
      v = mix(v, 0.10, smoothstep(0.44 - bw * 0.85, 0.44 + bw * 0.85, s));
      // Broad sweeping metallic sheen
      float sweep_t = clamp((s - 0.53) / 0.34, 0.0, 1.0);
      float sweep = mix(0.95, 0.18, smoothstep(0.0, 1.0, sweep_t));
      v = mix(v, sweep, smoothstep(0.53 - bw, 0.53 + bw, s));
      // Deep horizon shadow wrapping back to the primary highlight
      v = mix(v, 0.06, smoothstep(0.87 - bw, 0.87 + bw, s));
      return v;
    }

    static float sdRoundRect(float2 p, float2 b, float r) {
      float2 q = abs(p) - b + r;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }

    // Four colors around a loop: c0, c1, c2, c3, back to c0.
    static float3 palette(float t, constant U &u) {
      float s = fract(t) * 4.0;
      float f = smoothstep(0.0, 1.0, fract(s));
      if (s < 1.0) return mix(u.c0.rgb, u.c1.rgb, f);
      if (s < 2.0) return mix(u.c1.rgb, u.c2.rgb, f);
      if (s < 3.0) return mix(u.c2.rgb, u.c3.rgb, f);
      return mix(u.c3.rgb, u.c0.rgb, f);
    }

    // Position along a rounded rectangle's outline, 0 to 1, clockwise from the top left.
    static float perimeter(float2 p, float2 hb, float r) {
      float sx = 2.0 * (hb.x - r);
      float sy = 2.0 * (hb.y - r);
      float a = 1.5707963 * r;
      float total = 2.0 * sx + 2.0 * sy + 4.0 * a;
      float2 c = hb - r;
      float2 ap = abs(p);
      float s = 0.0;
      if (ap.x > c.x && ap.y > c.y) {
        float2 cc = float2(p.x < 0.0 ? -c.x : c.x, p.y < 0.0 ? -c.y : c.y);
        float2 v = p - cc;
        float ang = atan2(v.y, v.x);
        if (p.x >= 0.0 && p.y < 0.0) s = sx + (ang + 1.5707963) / 1.5707963 * a;
        else if (p.x >= 0.0) s = sx + a + sy + ang / 1.5707963 * a;
        else if (p.y >= 0.0) s = 2.0 * sx + sy + 2.0 * a + (ang - 1.5707963) / 1.5707963 * a;
        else s = 2.0 * sx + 2.0 * sy + 3.0 * a + (ang + 3.1415927) / 1.5707963 * a;
      } else {
        bool horizontal = ap.x <= c.x && (ap.y > c.y || (hb.y - ap.y) < (hb.x - ap.x));
        if (horizontal) {
          s = p.y < 0.0 ? p.x + c.x : sx + sy + 2.0 * a + (c.x - p.x);
        } else {
          s = p.x > 0.0 ? sx + a + (p.y + c.y) : 2.0 * sx + sy + 3.0 * a + (c.y - p.y);
        }
      }
      return fract(s / max(total, 1.0));
    }

    fragment float4 effect_borderBeam(VOut in [[stage_in]], constant U &u [[buffer(0)]]) {
      float2 p = in.position.xy - u.res * 0.5;
      float2 hb = max(u.res * 0.5 - u.inset, float2(1.0));
      float r = min(u.radius, min(hb.x, hb.y));
      float d = sdRoundRect(p, hb, r);
      float pos = perimeter(p, hb, r);
      float front = fract(u.time * 0.25);
      float behind = fract(front - pos);
      float len = clamp(u.extent, 0.02, 0.9);
      float trail = behind < len ? pow(1.0 - behind / len, 2.2) : 0.0;
      float lead = min(behind, 1.0 - behind);
      float beam = max(trail, exp(-sq(lead / 0.012)));
      float width = max(u.line, 1.0);
      float core = exp(-sq(d / width));
      float glow = exp(-abs(d) / (width * 2.0 + 2.5 * u.scale)) * 0.55;
      // The glow fades out across the bleed so it never ends in a hard edge at the view's bounds.
      float2 q = in.position.xy;
      float edge = min(min(q.x, u.res.x - q.x), min(q.y, u.res.y - q.y));
      glow *= smoothstep(0.0, max(u.inset, 1.0), edge);
      float3 color = palette(behind < len ? behind / len * 0.75 : 0.0, u);
      float alpha = clamp(beam * (core + glow) * u.strength * clamp(u.stage, 0.0, 1.0), 0.0, 1.0);
      return float4(color * alpha, alpha);
    }

    fragment float4 effect_orb(VOut in [[stage_in]], constant U &u [[buffer(0)]]) {
      float m = min(u.res.x, u.res.y);
      float2 p = (in.position.xy - u.res * 0.5) / (m * 0.5);
      float px = 2.0 / m;
      float think = clamp(u.stage, 0.0, 1.0);
      float speak = clamp(u.stage - 1.0, 0.0, 1.0);
      float low_b = u.bands.x * speak;
      float mid_b = (0.5 * u.bands.y + 0.5 * u.bands.z) * speak;
      float high_b = u.bands.w * speak;
      float ang_p = atan2(p.y, p.x);
      float high_ripple = high_b * 0.022 * sin(ang_p * 6.0 - u.time * 4.5);
      float orb_radius = 0.76
        + (1.0 - think) * 0.015 * sin(u.time * 1.4)
        + speak * (0.07 * u.level + 0.08 * low_b + 0.012 * sin(u.time * 5.0))
        + high_ripple;
      float r = length(p);
      float body = smoothstep(orb_radius + px, orb_radius - px, r);
      float2 q = p / max(orb_radius, 0.01);
      float z = sqrt(max(0.0, 1.0 - dot(q, q)));
      float t = u.time * (0.3 + 0.7 * think + 0.45 * speak);
      float2 w = q * 0.9 + float2(fbm(q * 1.1 + t * 0.3), fbm(q * 1.1 - t * 0.25 + 7.1)) * (0.6 + 0.6 * think + 0.55 * mid_b);
      float n = fbm(w + float2(t * 0.18 + mid_b * 0.35, -t * 0.12));
      float ang = atan2(q.y, q.x) / 6.2831853 + 0.5;
      float swirl = 0.5 + 0.5 * sin(ang * 6.2831853 + t * 1.2 + q.y * 2.0);
      float3 color = palette(n * 1.7 + swirl * (0.25 * think + 0.32 * mid_b) + t * 0.04 + (high_b - low_b) * 0.14, u);
      float3 normal = float3(q, z);
      float3 light = normalize(float3(-0.45, -0.6, 0.66));
      float diffuse = 0.72 + 0.28 * max(dot(normal, light), 0.0);
      float specular = pow(max(dot(reflect(-light, normal), float3(0.0, 0.0, 1.0)), 0.0), 10.0) * (0.22 + 0.32 * high_b);
      float rim = pow(1.0 - z, 3.0);
      float sweep = think * pow(max(cos(ang * 6.2831853 - t * 2.6), 0.0), 8.0) * rim * 1.4;
      float treble_rim = high_b * rim * 0.85;
      color = color * diffuse + specular + rim * mix(0.08, 0.3, u.dark) + sweep + treble_rim;
      float halo = (1.0 - body) * exp(-max(r - orb_radius, 0.0) / (0.1 + 0.06 * low_b))
        * (0.18 + 0.2 * think + 0.22 * speak * u.level + 0.22 * high_b);
      float3 halo_color = palette(t * 0.04 + 0.25 + high_b * 0.2, u);
      float alpha = clamp((body + halo) * u.strength, 0.0, 1.0);
      float3 rgb = (body * min(color, 1.0) + halo * halo_color) * u.strength;
      return float4(min(rgb, float3(alpha)), alpha);
    }

    fragment float4 effect_voiceGlow(VOut in [[stage_in]], constant U &u [[buffer(0)]]) {
      float2 uv = in.position.xy / u.res;
      float v = 1.0 - uv.y;
      float x = uv.x;
      float work = clamp(u.stage, 0.0, 1.0);
      // Four overlapping spectral columns across the width: lows, low-mids, high-mids, highs.
      float drift = 0.04 * sin(u.time * 1.1);
      float g0 = exp(-sq((x - (0.18 + drift)) / 0.24));
      float g1 = exp(-sq((x - (0.40 - drift * 0.8)) / 0.21));
      float g2 = exp(-sq((x - (0.62 + drift * 0.7)) / 0.19));
      float g3 = exp(-sq((x - (0.83 - drift)) / 0.16));
      float band_weight = g0 + g1 + g2 + g3 + 0.001;
      float band_energy = (g0 * u.bands.x + g1 * u.bands.y + g2 * u.bands.z + g3 * u.bands.w) / band_weight;
      float bass_lift = u.bands.x * 0.26;
      float treble_ripple = u.bands.w * (0.5 + 0.5 * sin(x * 19.0 - u.time * 5.2)) * 0.24;
      float lobes = 0.55 + 0.45 * (0.5 * sin(x * 6.2 + u.time * 1.7) + 0.3 * sin(x * 11.3 - u.time * 2.3) + 0.2 * sin(x * 3.1 + u.time * 0.9));
      float reactive = clamp(mix(u.level, band_energy, 0.72) + bass_lift + treble_ripple, 0.0, 1.25);
      float reach = u.extent * (0.07 + 0.93 * reactive) * mix(lobes, 1.0, 0.42);
      float center = 0.5 + 0.38 * sin(u.time * 1.6);
      float beam = exp(-sq((x - center) / 0.16));
      reach = mix(reach, u.extent * (0.06 + 0.42 * beam), work);
      float glow = exp(-v / max(reach, 0.002));
      float edge = smoothstep(0.0, 0.06, x) * smoothstep(1.0, 0.94, x);
      float hue_shift = (u.bands.w - u.bands.x) * 0.12;
      float3 color = palette(x * 0.9 + u.time * 0.06 + hue_shift, u);
      float hot_core = exp(-v / max(reach * (0.2 + 0.12 * u.bands.w), 0.001));
      color = mix(color, float3(1.0), hot_core * mix(0.22, 0.55, u.dark) * (0.75 + 0.5 * u.bands.w));
      float alpha = clamp(glow * mix(0.6, 1.0, edge) * u.strength, 0.0, 1.0);
      return float4(color * alpha, alpha);
    }

    fragment float4 effect_voiceRing(VOut in [[stage_in]], constant U &u [[buffer(0)]]) {
      float m = min(u.res.x, u.res.y);
      float2 p = (in.position.xy - u.res * 0.5) / (m * 0.5);
      float px = 2.0 / m;
      float ang = atan2(p.y, p.x);
      float around = ang / 6.2831853 + 0.5;
      float listen = clamp(u.stage, 0.0, 1.0);
      float work = clamp(u.stage - 1.0, 0.0, 1.0);
      float low_b = u.bands.x * listen;
      float mid_b = (0.55 * u.bands.y + 0.45 * u.bands.z) * listen;
      float high_b = u.bands.w * listen;
      float lv = u.level * listen;
      float r = length(p);
      float3 rgb = float3(0.0);
      float alpha = 0.0;
      for (int i = 0; i < 3; i++) {
        float fi = float(i);
        // Inner loop follows lows (2-3 lobes), middle follows mids (4-5), outer follows highs (7-9 ripples).
        float band_i = i == 0 ? low_b : (i == 1 ? mid_b : high_b);
        float freq_a = i == 0 ? 2.0 : (i == 1 ? 4.0 : 7.0);
        float freq_b = i == 0 ? 3.0 : (i == 1 ? 5.0 : 9.0);
        float width_i = max(u.line * px, px) * (1.0 + band_i * (i == 0 ? 1.15 : (i == 1 ? 0.85 : 0.65)));
        float wobble = (0.012 + (0.06 * lv + 0.11 * band_i))
          * (0.6 * sin(ang * freq_a + u.time * (1.1 + 0.55 * fi) + fi * 2.1)
            + 0.4 * sin(ang * freq_b - u.time * (1.7 + 0.45 * fi) + fi));
        float ring_radius = u.extent + fi * 0.036 * (1.0 + lv * 1.1 + band_i * 1.4) + low_b * 0.045 + wobble;
        float d = abs(r - ring_radius);
        float core = exp(-sq(d / width_i));
        float glow = exp(-d / (0.035 + 0.095 * max(lv, band_i))) * (0.28 + 0.22 * band_i);
        float a = (core + glow) * (1.0 - fi * 0.18);
        float3 ring_col = palette(around + u.time * 0.05 + fi * 0.18 + (high_b - low_b) * 0.08, u);
        if (i == 2) {
          ring_col = mix(ring_col, float3(1.0), high_b * 0.45);
        }
        rgb += ring_col * a;
        alpha += a;
      }
      float front = fract(u.time * 0.35);
      float behind = fract(front - around);
      float highlight = work * sq(max(1.0 - behind / 0.35, 0.0));
      float gain = 1.0 - work * 0.55 + highlight * 1.3;
      float boost = gain * u.strength;
      float out_alpha = clamp(alpha * boost, 0.0, 1.0);
      return float4(min(rgb * boost, float3(out_alpha)), out_alpha);
    }

    fragment float4 effect_liquidMetal(VOut in [[stage_in]], constant U &u [[buffer(0)]]) {
      // Shape mask first: pixels outside the fill or border skip all reflection math.
      float2 p = in.position.xy - u.res * 0.5;
      float2 hb = max(u.res * 0.5 - u.inset, float2(1.0));
      float r = min(u.radius, min(hb.x, hb.y));
      float d = sdRoundRect(p, hb, r);
      float fill = smoothstep(0.75, -0.75, d);
      float half_line = max(u.line, 1.0) * 0.5;
      float ring_signed = d + half_line;
      float border = smoothstep(half_line + 0.75, half_line - 0.75, abs(ring_signed));
      float is_border = clamp(u.stage, 0.0, 1.0);
      float mask = mix(fill, border, is_border);
      float alpha = clamp(mask * u.strength, 0.0, 1.0);
      if (alpha <= 0.0) {
        return float4(0.0);
      }

      // Smooth SDF outward normal for convex liquid meniscus refraction around corners and rims.
      float eps = max(u.scale * 1.25, 1.0);
      float2 grad_d = float2(
        sdRoundRect(p + float2(eps, 0.0), hb, r) - d,
        sdRoundRect(p + float2(0.0, eps), hb, r) - d
      );
      float2 shape_n = grad_d / max(length(grad_d), 0.0001);

      // Meniscus dome profile: steep curvature near the perimeter, smooth taut lens at the center.
      float min_half = max(min(hb.x, hb.y), 1.0);
      float span_half = max(length(hb) * 0.72, 1.0);
      float aspect = max(hb.x, hb.y) / min_half;
      float wide_factor = clamp((aspect - 1.35) / 3.5, 0.0, 1.0);
      float bevel_span = clamp(min_half * 0.44, 6.0 * u.scale, 38.0 * u.scale);
      float fill_depth = clamp(-d / bevel_span, 0.0, 1.0);
      float fill_dome = 1.0 - pow(max(1.0 - fill_depth, 0.0001), 2.3);
      float tube_u = clamp(ring_signed / max(half_line, 1.0), -1.0, 1.0);
      float border_dome = sqrt(max(0.0, 1.0 - tube_u * tube_u));
      float dome = mix(fill_dome, border_dome, is_border);
      float rim_curve = 1.0 - dome;

      // Span-normalized coordinates keep wide pills and borders sleek instead of densely striped,
      // while matching radius normalization on square/circular emblems.
      float2 uv = p / span_half;
      float flow_t = u.time * 0.24 + 0.65;
      float n1 = gnoise(uv * 1.4 + float2(flow_t * 0.55, -flow_t * 0.38));
      float n2 = gnoise(uv * 2.8 + float2(n1 * 1.0 - flow_t * 0.32, n1 * 0.8 + flow_t * 0.48));
      float fluid = n1 * 0.68 + n2 * 0.32;

      // Diagonal studio reflection coordinate bent by the curved meniscus and molten ripples.
      float diag = uv.x * 0.52 - uv.y * 0.68;
      float tilt = 0.42 - 0.16 * clamp(diag, -1.0, 1.0);
      float ct = cos(tilt);
      float st = sin(tilt);
      float2 rot_uv = float2(uv.x * ct - uv.y * st, uv.x * st + uv.y * ct);

      float rim_bend = dot(shape_n, float2(0.62, -0.78)) * rim_curve * (1.05 - 0.35 * is_border)
        + rim_curve * rim_curve * (0.92 - 0.45 * is_border);
      float tube_bend = tube_u * is_border * 0.34;
      float phase_freq = mix(0.76, 0.52, max(wide_factor * 0.7, is_border));
      float phase = (rot_uv.x * 0.72 + rot_uv.y * 0.28) * phase_freq
        + rim_bend + tube_bend
        + fluid * (0.44 + 0.78 * rim_curve * (1.0 - 0.5 * is_border))
        - flow_t * 0.32;

      // Sharp reflections on the curved meniscus, silkier across wide button crowns.
      float blur_w = mix(mix(0.048, 0.085, wide_factor), 0.018, rim_curve);
      float disp = (0.014 + 0.042 * rim_curve) * (0.65 + 0.55 * abs(fluid)) * (1.0 - 0.35 * wide_factor * (1.0 - rim_curve));
      float ch_r = chrome_band(phase + disp * 1.15, blur_w);
      float ch_g = chrome_band(phase, blur_w * 0.94);
      float ch_b = chrome_band(phase - disp * 1.35, blur_w * 1.06);
      float3 chrome = float3(ch_r, ch_g, ch_b);

      // Map studio reflections to polished silver (light) or liquid obsidian chrome (dark).
      // Wide filled controls soften the center contrast slightly so foreground labels stay crisp.
      float center_lift = (1.0 - rim_curve) * (1.0 - is_border);
      float label_cushion = center_lift * mix(0.32, 0.85, wide_factor);
      float3 light_low = mix(float3(0.18, 0.21, 0.27), float3(0.62, 0.65, 0.71), label_cushion);
      float3 light_high = float3(0.99, 0.995, 1.0);
      float3 dark_low = float3(0.035, 0.04, 0.055);
      float3 dark_high = mix(float3(0.92, 0.95, 1.0), float3(0.46, 0.51, 0.60), label_cushion);
      float3 low_col = mix(light_low, dark_low, u.dark);
      float3 high_col = mix(light_high, dark_high, u.dark);
      float3 color = mix(low_col, high_col, chrome);

      // Optional metallic tint (e.g., accent cobalt or molten gold): tint midtones while keeping white specular peaks.
      float spec_peak = pow(max(clamp((ch_r + ch_g + ch_b) / 3.0, 0.0, 1.0), 0.0001), 3.0);
      float3 tinted = mix(color * (u.c0.rgb * 1.25 + 0.08), mix(u.c0.rgb, float3(1.0), 0.75), spec_peak * 0.75);
      color = mix(color, tinted, 0.52 * u.c0.a);

      // Crisp 3D beveled edge catchlight (top-left studio key light + subtle cool bottom bounce).
      float edge_line = exp(-abs(d + 1.1 * u.scale) / (1.8 * u.scale));
      float key_light = clamp(dot(shape_n, normalize(float2(-0.45, -0.89))) * 0.5 + 0.5, 0.0, 1.0);
      float bounce_light = clamp(dot(shape_n, normalize(float2(0.35, 0.94))), 0.0, 1.0);
      float3 catchlight = float3(1.0) * edge_line * pow(max(key_light, 0.0001), 1.6) * mix(0.65, 0.55, u.dark)
        + float3(0.75, 0.86, 1.0) * edge_line * bounce_light * mix(0.18, 0.24, u.dark);
      color = clamp(color + catchlight * (1.0 - is_border * 0.45), 0.0, 1.0);

      return float4(color * alpha, alpha);
    }

    fragment float4 effect_generation(VOut in [[stage_in]], constant U &u [[buffer(0)]]) {
      float cell = max(u.extent * u.scale, 2.0);
      float2 ci = floor(in.position.xy / cell);
      float2 cf = fract(in.position.xy / cell);
      float h = hash21(ci);
      float churn = vnoise(ci * 0.18 + float2(u.time * 0.6, -u.time * 0.4));
      float flicker = hash21(ci + floor(u.time * 6.0));
      float n = churn * 0.75 + flicker * 0.25;
      float3 color = palette(n * 0.9 + u.time * 0.03, u) * (0.72 + 0.36 * n);
      float bevel = smoothstep(0.0, 0.12, cf.x) * smoothstep(0.0, 0.12, cf.y);
      color *= mix(0.86, 1.0, bevel);
      float2 at = (ci + 0.5) * cell / u.res;
      float threshold = mix(h, at.y * 0.6 + at.x * 0.4, 0.45);
      float k = clamp(u.stage, 0.0, 1.0) * 1.2;
      float covered = 1.0 - smoothstep(threshold, threshold + 0.1, k);
      float glint = exp(-sq((k - threshold - 0.05) / 0.05)) * 0.5 * step(0.001, k);
      color = min(color + glint, 1.0);
      float alpha = clamp(covered * u.strength, 0.0, 1.0);
      return float4(color * alpha, alpha);
    }

    static float smin(float a, float b, float k) {
      float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
      return mix(b, a, h) - k * h * (1.0 - h);
    }

    static float sdCapsule(float2 p, float2 a, float2 b, float r) {
      float2 pa = p - a;
      float2 ba = b - a;
      float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.0001), 0.0, 1.0);
      return length(pa - ba * h) - r;
    }

    fragment float4 effect_gooey(VOut in [[stage_in]], constant U &u [[buffer(0)]]) {
      float2 p = in.position.xy;
      float dot_size = max(u.extent * u.scale, 2.0);
      float k = dot_size * 0.9;
      float gap = dot_size * 2.2;
      int dots_count = int(clamp(u.count, 1.0, 12.0));
      // Right to left, the first slot sits at the right: step from the far end.
      float dir = u.rtl > 0.5 ? -1.0 : 1.0;
      float x_first = u.res.x * 0.5 - dir * (float(dots_count) - 1.0) * gap * 0.5;
      float cy = u.res.y * 0.5;
      float loader = clamp(u.stage, 0.0, 1.0);
      // The indicator and the loader blend only mid-transition; otherwise one of them is skipped.
      float dots = 1e5;
      for (int i = 0; i < 12; i++) {
        if (i < dots_count && loader < 1.0) {
          dots = smin(dots, length(p - float2(x_first + dir * float(i) * gap, cy)) - dot_size * 0.5, k);
        }
      }
      float2 a = float2(x_first + dir * min(u.head, u.tail) * gap, cy);
      float2 b = float2(x_first + dir * max(u.head, u.tail) * gap, cy);
      float active = sdCapsule(p, a, b, dot_size * 0.62);
      float indicator = smin(dots, active, k);
      float mix_active = clamp(0.5 + (dots - active) / (k * 0.35), 0.0, 1.0);
      float m = min(u.res.x, u.res.y);
      float2 c = u.res * 0.5;
      float orbit = m * 0.2;
      float blobs = 1e5;
      for (int i = 0; i < 3; i++) {
        if (loader > 0.0) {
          float fi = float(i);
          float phase = u.time * (1.6 + fi * 0.45) + fi * 2.094;
          float2 center = c + float2(cos(phase), sin(phase * 1.3)) * orbit * (0.55 + 0.45 * sin(u.time * 0.9 + fi));
          blobs = smin(blobs, length(p - center) - m * (0.15 - fi * 0.02), m * 0.18);
        }
      }
      float d = mix(indicator, blobs, loader);
      float shape = smoothstep(0.75, -0.75, d);
      float3 inactive = u.c1.rgb;
      float3 color = mix(mix(inactive, u.c0.rgb, mix_active), palette(atan2(p.y - c.y, p.x - c.x) / 6.2831853 + u.time * 0.05, u), loader);
      float base_alpha = mix(mix(u.c1.a, u.c0.a, mix_active), 1.0, loader);
      float alpha = clamp(shape * base_alpha * u.strength, 0.0, 1.0);
      return float4(color * alpha, alpha);
    }
    """

  /// The effect names the host accepts.
  static let effects = ["borderBeam", "orb", "voiceGlow", "voiceRing", "liquidMetal", "generation", "gooey"]
  static let functions = effects.map { "effect_" + $0 }

  /// The fragment function of an effect name, or nil for an unknown one (which draws nothing).
  static func function(for effect: String) -> String? {
    effects.contains(effect) ? "effect_" + effect : nil
  }
}
