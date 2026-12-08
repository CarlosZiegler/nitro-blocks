// JNI adapter of the shared chart core for `ChartCore.kt`. Samples arrive through the C++
// `ChartSamplesStore`; the view only configures, reads and draws the session it shares. `android/nitro-ui.cmake` compiles it into
// the app's runtime library, which already links the kit's C++ (KitControls), so ART finds these
// `Java_` symbols when the runtime library loads. Every call comes from the main thread.
#include <jni.h>

#include <algorithm>
#include <cmath>

#include "KitChartCore.h"

namespace {
KCChart* chartOf(jlong handle) { return reinterpret_cast<KCChart*>(handle); }

KCView viewOf(jdouble start, jdouble span, jdouble min, jdouble max, jdouble pixels) {
  return KCView{start, span, min, max, pixels};
}

}  // namespace

extern "C" {

JNIEXPORT jlong JNICALL Java_com_margelo_nitro_uikit_ChartCore_acquire(JNIEnv*, jobject, jlong id) {
  return reinterpret_cast<jlong>(kc_chart_acquire(id));
}

JNIEXPORT void JNICALL Java_com_margelo_nitro_uikit_ChartCore_release(JNIEnv*, jobject, jlong handle) {
  kc_chart_release(chartOf(handle));
}

JNIEXPORT void JNICALL Java_com_margelo_nitro_uikit_ChartCore_configure(
    JNIEnv*, jobject, jlong handle, jint seriesCount, jlong capacity, jint curve, jint reduction, jboolean live,
    jboolean includeZero, jboolean nice, jdouble tickCount, jdouble fixedMin, jdouble fixedMax) {
  const KCConfig config{seriesCount, capacity, curve, reduction, live ? 1 : 0, includeZero ? 1 : 0, nice ? 1 : 0,
                        tickCount, fixedMin, fixedMax};
  kc_chart_configure(chartOf(handle), &config);
}

JNIEXPORT jlong JNICALL Java_com_margelo_nitro_uikit_ChartCore_revision(JNIEnv*, jobject, jlong handle) {
  return kc_chart_revision(chartOf(handle));
}

JNIEXPORT jlong JNICALL Java_com_margelo_nitro_uikit_ChartCore_firstIndex(JNIEnv*, jobject, jlong handle) {
  return kc_chart_first_index(chartOf(handle));
}

JNIEXPORT jlong JNICALL Java_com_margelo_nitro_uikit_ChartCore_lastIndex(JNIEnv*, jobject, jlong handle) {
  return kc_chart_last_index(chartOf(handle));
}

JNIEXPORT jdouble JNICALL Java_com_margelo_nitro_uikit_ChartCore_value(JNIEnv*, jobject, jlong handle, jint series,
                                                                       jlong index) {
  return kc_chart_value(chartOf(handle), series, index);
}

JNIEXPORT void JNICALL Java_com_margelo_nitro_uikit_ChartCore_domain(JNIEnv* env, jobject, jlong handle,
                                                                     jdoubleArray out) {
  double values[2] = {0, 1};
  kc_chart_domain(chartOf(handle), &values[0], &values[1]);
  if (out != nullptr && env->GetArrayLength(out) >= 2) env->SetDoubleArrayRegion(out, 0, 2, values);
}

JNIEXPORT jint JNICALL Java_com_margelo_nitro_uikit_ChartCore_ticks(JNIEnv* env, jobject, jlong handle,
                                                                    jdoubleArray out) {
  double values[64];
  const jint count = kc_chart_ticks(chartOf(handle), values, 64);
  if (out != nullptr) {
    const jint room = std::min<jint>(std::min<jint>(count, 64), env->GetArrayLength(out));
    if (room > 0) env->SetDoubleArrayRegion(out, 0, room, values);
  }
  return count;
}

/// Builds and copies the series' path data into `out` when it fits; returns its length either way.
/// A caller with too small an array grows it and calls `copyPath`, which does not build again.
JNIEXPORT jint JNICALL Java_com_margelo_nitro_uikit_ChartCore_build(JNIEnv* env, jobject, jlong handle, jint series,
                                                                    jdouble start, jdouble span, jdouble min,
                                                                    jdouble max, jdouble pixels, jfloatArray out) {
  const KCView view = viewOf(start, span, min, max, pixels);
  int32_t length = 0;
  const float* path = kc_chart_build(chartOf(handle), series, &view, &length);
  if (out != nullptr && path != nullptr && length > 0 && env->GetArrayLength(out) >= length) {
    env->SetFloatArrayRegion(out, 0, length, path);
  }
  return length;
}

JNIEXPORT jint JNICALL Java_com_margelo_nitro_uikit_ChartCore_copyPath(JNIEnv* env, jobject, jlong handle,
                                                                       jint series, jfloatArray out) {
  int32_t length = 0;
  const float* path = kc_chart_last_path(chartOf(handle), series, &length);
  if (out != nullptr && path != nullptr && length > 0 && env->GetArrayLength(out) >= length) {
    env->SetFloatArrayRegion(out, 0, length, path);
  }
  return length;
}

JNIEXPORT jlong JNICALL Java_com_margelo_nitro_uikit_ChartCore_nearest(JNIEnv*, jobject, jlong handle, jdouble start,
                                                                       jdouble span, jdouble unitX) {
  const KCView view = viewOf(start, span, 0, 1, 1);
  return kc_chart_nearest(chartOf(handle), &view, unitX);
}

JNIEXPORT jint JNICALL Java_com_margelo_nitro_uikit_ChartCore_bins(JNIEnv* env, jobject, jlong handle, jint series,
                                                                   jlong from, jlong to, jint count,
                                                                   jdoubleArray summaries, jlongArray indexes) {
  if (count <= 0 || summaries == nullptr || indexes == nullptr) return 0;
  if (env->GetArrayLength(summaries) < count * 3 || env->GetArrayLength(indexes) < count) return 0;
  jdouble* out = env->GetDoubleArrayElements(summaries, nullptr);
  jlong* peaks = env->GetLongArrayElements(indexes, nullptr);
  int64_t local[256];
  int64_t* target = count <= 256 ? local : nullptr;
  jint bins = 0;
  if (target != nullptr) {
    bins = kc_chart_bins(chartOf(handle), series, from, to, count, out, target);
    for (jint index = 0; index < bins; index++) peaks[index] = static_cast<jlong>(target[index]);
  }
  env->ReleaseDoubleArrayElements(summaries, out, 0);
  env->ReleaseLongArrayElements(indexes, peaks, 0);
  return bins;
}

JNIEXPORT jdouble JNICALL Java_com_margelo_nitro_uikit_ChartCore_now(JNIEnv*, jobject) { return kc_chart_now(); }

JNIEXPORT jdouble JNICALL Java_com_margelo_nitro_uikit_ChartCore_time(JNIEnv*, jobject, jlong handle, jint series,
                                                                      jlong index) {
  return kc_chart_time(chartOf(handle), series, index);
}

JNIEXPORT jint JNICALL Java_com_margelo_nitro_uikit_ChartCore_ticksOf(JNIEnv* env, jobject, jdouble min, jdouble max,
                                                                      jdouble count, jdoubleArray out) {
  double values[64];
  const jint total = kc_chart_ticks_of(min, max, count, values, 64);
  if (out != nullptr) {
    const jint room = std::min<jint>(std::min<jint>(total, 64), env->GetArrayLength(out));
    if (room > 0) env->SetDoubleArrayRegion(out, 0, room, values);
  }
  return total;
}

JNIEXPORT void JNICALL Java_com_margelo_nitro_uikit_ChartCore_liveConfigure(JNIEnv*, jobject, jlong handle,
                                                                            jdouble window, jdouble smoothing,
                                                                            jboolean exaggerate, jboolean snap,
                                                                            jboolean paused, jint momentum,
                                                                            jboolean pulse, jboolean loading,
                                                                            jint hiddenSeries) {
  const KCLiveConfig config{window, smoothing, exaggerate ? 1 : 0, snap ? 1 : 0, paused ? 1 : 0,
                            momentum, pulse ? 1 : 0, loading ? 1 : 0, static_cast<uint32_t>(hiddenSeries)};
  kc_chart_live_configure(chartOf(handle), &config);
}

/// Steps the live line and writes the frame into `out` (`ChartCore.FRAME_*` order), allocating nothing.
JNIEXPORT void JNICALL Java_com_margelo_nitro_uikit_ChartCore_liveStep(JNIEnv* env, jobject, jlong handle, jdouble now,
                                                                       jdoubleArray out) {
  KCLiveFrame frame{};
  kc_chart_live_step(chartOf(handle), now, &frame);
  constexpr jsize count = 17;
  if (out == nullptr || env->GetArrayLength(out) < count) return;
  const double values[count] = {frame.now,   frame.window,    frame.min,
                             frame.max,      frame.targetMin, frame.targetMax,
                             static_cast<double>(frame.momentum), static_cast<double>(frame.settling),
                             static_cast<double>(frame.hasHead),  frame.tint,
                             frame.arrowUp,  frame.arrowDown, frame.chevron0,
                             frame.chevron1, frame.pulse,     frame.badge, frame.dataOpacity};
  env->SetDoubleArrayRegion(out, 0, count, values);
}

/// Builds one live series and copies its path data into `out` when it fits; the head (unit x, y)
/// always goes into `head`. Returns the length; a caller with too small an array grows it and
/// calls `copyPath`.
JNIEXPORT jint JNICALL Java_com_margelo_nitro_uikit_ChartCore_buildLive(JNIEnv* env, jobject, jlong handle,
                                                                        jint series, jdouble headX,
                                                                        jdouble pixels, jfloatArray out,
                                                                        jfloatArray head) {
  int32_t length = 0;
  float tip[2] = {NAN, NAN};
  const float* path = kc_chart_build_live(chartOf(handle), series, headX, pixels, &length, tip);
  if (out != nullptr && path != nullptr && length > 0 && env->GetArrayLength(out) >= length) {
    env->SetFloatArrayRegion(out, 0, length, path);
  }
  if (head != nullptr && env->GetArrayLength(head) >= 2) env->SetFloatArrayRegion(head, 0, 2, tip);
  return length;
}

JNIEXPORT jdouble JNICALL Java_com_margelo_nitro_uikit_ChartCore_liveHead(JNIEnv*, jobject, jlong handle,
                                                                          jint series) {
  return kc_chart_live_head(chartOf(handle), series);
}

JNIEXPORT jdouble JNICALL Java_com_margelo_nitro_uikit_ChartCore_liveTimeAt(JNIEnv*, jobject, jlong handle,
                                                                            jdouble unitX, jdouble headX) {
  return kc_chart_live_time_at(chartOf(handle), unitX, headX);
}

JNIEXPORT jdouble JNICALL Java_com_margelo_nitro_uikit_ChartCore_pathY(JNIEnv*, jobject, jlong handle, jint series,
                                                                       jdouble unitX) {
  return kc_chart_path_y(chartOf(handle), series, unitX);
}

JNIEXPORT jint JNICALL Java_com_margelo_nitro_uikit_ChartCore_placeholder(JNIEnv* env, jobject, jlong handle,
                                                                          jdouble time, jfloatArray out) {
  int32_t length = 0;
  const float* path = kc_chart_placeholder(chartOf(handle), time, &length);
  if (out != nullptr && path != nullptr && length > 0 && env->GetArrayLength(out) >= length) {
    env->SetFloatArrayRegion(out, 0, length, path);
  }
  return length;
}

}  // extern "C"
