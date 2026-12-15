// The live line follows Liveline by Benji Taylor (https://github.com/benjitaylor/liveline), MIT
// licensed. Its notice is in src/components/live-line/LICENSE.liveline.
#include "ChartLive.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <limits>

#include "ChartSession.hpp"

namespace kitchart {

namespace {
constexpr double kNaN = std::numeric_limits<double>::quiet_NaN();
constexpr double kFrame = 1.0 / 60;
/// Samples kept easing toward their value per series; older ones land at once.
constexpr size_t kMaxTail = 64;
/// The window morph after `window` changes, in seconds.
constexpr double kWindowMorph = 0.75;
constexpr double kPulsePeriod = 1.5;
constexpr double kPulseVisible = 0.9;

double easeInOut(double t) { return t < 0.5 ? 4 * t * t * t : 1 - std::pow(-2 * t + 2, 3) / 2; }

/// Half the width of min…max, finite for any finite bounds.
double halfRange(double min, double max) { return max / 2 - min / 2; }

/// A tight domain around low…high for `exaggerate`: 15 % padding, no rounding to ticks.
Domain tightDomain(double low, double high) {
  double half = high / 2 - low / 2;
  if (!(half > 0)) half = std::max(std::fabs(high) * 0.0005, 1e-9);
  const double pad = half * 0.3;
  const double min = low - pad;
  const double max = high + pad;
  if (std::isfinite(min) && std::isfinite(max) && max > min) return {min, max};
  return {low, high > low ? high : low + 1};
}
}  // namespace

double chartNow() {
  using namespace std::chrono;
  return duration_cast<duration<double>>(system_clock::now().time_since_epoch()).count();
}

double unitYOf(double value, double min, double max) {
  const double half = halfRange(min, max);
  if (!(half > 0) || !std::isfinite(half)) return 0.5;
  return 1 - (value / 2 - min / 2) / half;
}

double valueAtUnitY(double unitY, double min, double max) {
  const double half = halfRange(min, max);
  if (!(half > 0) || !std::isfinite(half)) return min;
  // max - unitY * (max - min), in halves.
  return (max / 2 - unitY * half) * 2;
}

double frameFactor(double rate, double dt) {
  if (!(rate > 0)) return 0;
  if (rate >= 1) return 1;
  const double frames = std::clamp(dt, 0.0, 0.05) / kFrame;
  return 1 - std::pow(1 - rate, frames);
}

double headRate(double smoothing, double gap, double range) {
  const double share = range > 0 && std::isfinite(range) ? std::min(std::fabs(gap) / range, 1.0) : 1.0;
  return std::clamp(smoothing + 0.2 * (1 - share), 0.0, 1.0);
}

int32_t detectMomentum(const double* values, int64_t count) {
  // The newest 20 finite samples.
  double window[20];
  int64_t n = 0;
  for (int64_t index = count - 1; index >= 0 && n < 20; index--) {
    if (std::isfinite(values[index])) window[n++] = values[index];
  }
  if (n < 5) return 0;
  double low = window[0];
  double high = window[0];
  for (int64_t index = 1; index < n; index++) {
    low = std::min(low, window[index]);
    high = std::max(high, window[index]);
  }
  const double range = high / 2 - low / 2;
  if (!(range > 0)) return 0;
  // window[0] is the newest; window[4] is five samples back.
  const double delta = window[0] / 2 - window[4] / 2;
  if (delta > 0.12 * range) return 1;
  if (delta < -0.12 * range) return -1;
  return 0;
}

double pulseProgress(double time) {
  if (!std::isfinite(time)) return -1;
  const double phase = std::fmod(time, kPulsePeriod);
  const double progress = (phase < 0 ? phase + kPulsePeriod : phase) / kPulseVisible;
  return progress <= 1 ? progress : -1;
}

double chevronLevel(double time, int32_t chevron) {
  // A 0.9 s wave: each chevron rises over 0.2 s and settles over 0.4 s, the outer one 0.2 s later.
  constexpr double period = 0.9;
  double phase = std::fmod(time / period - chevron * 0.22, 1.0);
  if (phase < 0) phase += 1;
  const double t = phase * period;
  double bump = 0;
  if (t < 0.2) {
    bump = t / 0.2;
  } else if (t < 0.6) {
    bump = 1 - (t - 0.2) / 0.4;
  }
  return 0.29 + 0.68 * bump * bump * (3 - 2 * bump);
}

double pathYAt(const std::vector<float>& path, double unitX) {
  if (!std::isfinite(unitX)) return kNaN;
  double x0 = kNaN;
  double y0 = kNaN;
  size_t index = 0;
  const size_t end = path.size();
  while (index < end) {
    const float command = path[index];
    if (command == kPathMove || command == kPathLine) {
      if (index + 2 >= end) break;
      const double x1 = path[index + 1];
      const double y1 = path[index + 2];
      if (command == kPathLine && std::isfinite(x0) && unitX >= std::min(x0, x1) && unitX <= std::max(x0, x1)) {
        return x1 == x0 ? y1 : y0 + (y1 - y0) * (unitX - x0) / (x1 - x0);
      }
      if (command == kPathMove && unitX == x1) return y1;
      x0 = x1;
      y0 = y1;
      index += 3;
    } else {
      if (index + 6 >= end) break;
      const double c1x = path[index + 1], c1y = path[index + 2];
      const double c2x = path[index + 3], c2y = path[index + 4];
      const double x1 = path[index + 5], y1 = path[index + 6];
      if (std::isfinite(x0) && unitX >= std::min(x0, x1) && unitX <= std::max(x0, x1)) {
        // x(t) never turns back on these curves (controls lie between the ends): bisect it.
        auto at = [](double a, double b, double c, double d, double t) {
          const double u = 1 - t;
          return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
        };
        double low = 0;
        double high = 1;
        const bool rising = x1 >= x0;
        for (int iteration = 0; iteration < 40; iteration++) {
          const double middle = (low + high) / 2;
          const double x = at(x0, c1x, c2x, x1, middle);
          if ((x < unitX) == rising) {
            low = middle;
          } else {
            high = middle;
          }
        }
        return at(y0, c1y, c2y, y1, (low + high) / 2);
      }
      x0 = x1;
      y0 = y1;
      index += 7;
    }
  }
  return kNaN;
}

static double waveY(double x, double time) {
  return 0.5 + 0.1 * std::sin(x * 2 * M_PI * 1.2 + time * 1.1) + 0.04 * std::sin(x * 2 * M_PI * 3.1 - time * 0.7);
}

void placeholderPath(double time, std::vector<float>& out) {
  constexpr int64_t count = 32;
  double xs[count];
  double ys[count];
  for (int64_t index = 0; index < count; index++) {
    const double x = static_cast<double>(index) / (count - 1);
    xs[index] = x;
    ys[index] = waveY(x, time);
  }
  std::vector<double> scratch;
  out.clear();
  appendRun(out, xs, ys, count, Curve::Monotone, scratch);
}

// MARK: LiveLine

void LiveLine::configure(const LiveOptions& options) {
  const double previousWindow = options_.window;
  options_ = options;
  options_.window = std::isfinite(options.window) && options.window > 0 ? options.window : 30;
  options_.smoothing = std::isfinite(options.smoothing) ? std::clamp(options.smoothing, 0.0, 1.0) : 0.08;
  if (options_.window == previousWindow) return;
  if (options_.snap || std::isnan(lastReal_)) {
    frame_.window = options_.window;
    windowFrom_ = windowTo_ = options_.window;
    windowSince_ = kNaN;
    return;
  }
  // The window morphs from what is on screen now.
  windowFrom_ = frame_.window;
  windowTo_ = options_.window;
  windowSince_ = kNaN;
}

void LiveLine::resize(size_t count) {
  if (heads_.size() != count) heads_.resize(count);
}

void LiveLine::arrived(int32_t series, const SampleBuffer& buffer, int64_t count) {
  if (series < 0 || count <= 0) return;
  resize(std::max(heads_.size(), static_cast<size_t>(series) + 1));
  Head& head = heads_[static_cast<size_t>(series)];
  if (options_.snap || !std::isfinite(head.display)) return;
  const int64_t total = buffer.total();
  const int64_t from = std::max(buffer.first(), total - std::min<int64_t>(count, kMaxTail));
  for (int64_t index = from; index < total; index++) {
    if (!std::isfinite(buffer.unchecked(index))) continue;
    head.tail.push_back({index, head.display});
  }
  while (head.tail.size() > kMaxTail) head.tail.pop_front();
}

void LiveLine::reset(int32_t series) {
  if (series < 0 || static_cast<size_t>(series) >= heads_.size()) return;
  heads_[static_cast<size_t>(series)] = Head{};
  hasDomain_ = false;
}

double LiveLine::shown(int32_t series, int64_t index, double value) const {
  if (series < 0 || static_cast<size_t>(series) >= heads_.size()) return value;
  const auto& tail = heads_[static_cast<size_t>(series)].tail;
  if (tail.empty() || index < tail.front().index) return value;
  for (const Tail& entry : tail) {
    if (entry.index == index) return entry.shown;
  }
  return value;
}

double LiveLine::head(int32_t series) const {
  if (series < 0 || static_cast<size_t>(series) >= heads_.size()) return kNaN;
  return heads_[static_cast<size_t>(series)].display;
}

int64_t LiveLine::lastVisible(int32_t series) const {
  if (series < 0 || static_cast<size_t>(series) >= heads_.size()) return -1;
  return heads_[static_cast<size_t>(series)].last;
}

double LiveLine::unitX(double time, double headX) const {
  const double window = frame_.window > 0 ? frame_.window : 1;
  return (time - (frame_.now - window)) / window * headX;
}

double LiveLine::timeAt(double unitX, double headX) const {
  const double window = frame_.window > 0 ? frame_.window : 1;
  return frame_.now - window + (headX > 0 ? unitX / headX : 1) * window;
}

void LiveLine::step(double now, const std::vector<SampleBuffer>& series) {
  resize(series.size());
  const double real = std::isfinite(now) ? now : (std::isfinite(lastReal_) ? lastReal_ : 0);
  // A clock that went back counts as no time; a long stall as one capped step.
  const double elapsed = std::isfinite(lastReal_) ? std::max(real - lastReal_, 0.0) : 0;
  const double dt = std::min(elapsed, 0.05);
  lastReal_ = real;

  // The head's time: frozen while paused, then catching up with the real time.
  if (options_.paused || wasPaused_) lag_ += elapsed;
  wasPaused_ = options_.paused;
  if (!options_.paused && lag_ > 0) {
    lag_ = options_.snap ? 0 : lag_ * (1 - frameFactor(0.12, dt));
    if (lag_ < 0.001) lag_ = 0;
  }
  frame_.now = real - lag_;

  // The window morph.
  if (windowFrom_ != windowTo_ && !options_.snap) {
    if (!std::isfinite(windowSince_)) windowSince_ = real;
    const double t = std::clamp((real - windowSince_) / kWindowMorph, 0.0, 1.0);
    frame_.window = windowFrom_ + (windowTo_ - windowFrom_) * easeInOut(t);
    if (t >= 1) windowFrom_ = windowTo_;
  } else {
    frame_.window = options_.window;
    windowFrom_ = windowTo_ = options_.window;
  }

  stepHeads(dt, series);
  if (!frame_.hasHead || options_.snap) {
    showingLoading_ = !frame_.hasHead && options_.loading && !options_.snap;
    loadingTime_ = real;
    revealSince_ = kNaN;
  } else if (showingLoading_) {
    showingLoading_ = false;
    revealSince_ = real;
  }
  const double reveal = std::isfinite(revealSince_) ? std::clamp((real - revealSince_) / 0.2, 0.0, 1.0) : 1;
  frame_.dataOpacity = 1 - std::pow(1 - reveal, 3);
  frame_.settling = frame_.settling || reveal < 1;
  stepDomain(dt, series);
  stepCues(real, dt, series);
}

void LiveLine::stepHeads(double dt, const std::vector<SampleBuffer>& series) {
  const double range = 2 * halfRange(frame_.min, frame_.max);
  bool any = false;
  bool moving = false;
  for (size_t s = 0; s < series.size(); s++) {
    const SampleBuffer& buffer = series[s];
    Head& head = heads_[s];
    head.last = -1;
    if (buffer.size() == 0) {
      head = Head{};
      continue;
    }
    // The newest finite sample at or before the head's time.
    int64_t last = buffer.firstAtOrAfter(std::nextafter(frame_.now, std::numeric_limits<double>::infinity())) - 1;
    while (last >= buffer.first() && !std::isfinite(buffer.unchecked(last))) last--;
    if (last < buffer.first()) {
      head.display = kNaN;
      head.target = kNaN;
      continue;
    }
    head.last = last;
    head.target = buffer.unchecked(last);
    // Tail entries that fell out of the buffer are gone.
    while (!head.tail.empty() && head.tail.front().index < buffer.first()) head.tail.pop_front();
    if (!std::isfinite(head.display) || options_.snap) {
      head.display = head.target;
      head.tail.clear();
    } else {
      const double gap = head.target - head.display;
      head.display += gap * frameFactor(headRate(options_.smoothing, gap, range), dt);
      if (!(std::fabs(head.target - head.display) > range * 0.001)) head.display = head.target;
      for (Tail& entry : head.tail) {
        const double value = buffer.at(entry.index);
        const double step = value - entry.shown;
        entry.shown += step * frameFactor(headRate(options_.smoothing, step, range), dt);
        if (!(std::fabs(value - entry.shown) > range * 0.001)) entry.shown = value;
      }
      // Settled samples at the old end leave the tail.
      while (!head.tail.empty() && head.tail.front().shown == buffer.at(head.tail.front().index)) {
        head.tail.pop_front();
      }
    }
    any = any || !(s < 32 && (options_.hiddenSeries & (uint32_t{1} << s)));
    moving = moving || head.display != head.target || !head.tail.empty();
  }
  frame_.hasHead = any;
  frame_.settling = moving;
}

void LiveLine::stepDomain(double dt, const std::vector<SampleBuffer>& series) {
  // The extremes of what is drawn: the visible samples (as drawn) and every head.
  double low = std::numeric_limits<double>::infinity();
  double high = -std::numeric_limits<double>::infinity();
  const double left = frame_.now - frame_.window;
  for (size_t s = 0; s < series.size(); s++) {
    if (s < 32 && (options_.hiddenSeries & (uint32_t{1} << s))) continue;
    const SampleBuffer& buffer = series[s];
    const Head& head = heads_[s];
    if (head.last < 0) continue;
    const int64_t from = std::max(buffer.first(), buffer.firstAtOrAfter(left) - 1);
    for (int64_t index = from; index <= head.last; index++) {
      const double value = shown(static_cast<int32_t>(s), index, buffer.unchecked(index));
      if (!std::isfinite(value)) continue;
      low = std::min(low, value);
      high = std::max(high, value);
    }
    if (std::isfinite(head.display)) {
      low = std::min(low, head.display);
      high = std::max(high, head.display);
    }
  }
  if (!(low <= high)) return;
  Domain next = options_.exaggerate ? tightDomain(low, high)
                                    : liveDomain(hasDomain_ ? &target_ : nullptr, low, high, 0.1, 0.5, options_.tickCount);
  if (std::isfinite(options_.fixedMin)) next.min = options_.fixedMin;
  if (std::isfinite(options_.fixedMax)) next.max = options_.fixedMax;
  if (!(next.max > next.min)) next.max = next.min + 1;
  target_ = next;
  frame_.targetMin = next.min;
  frame_.targetMax = next.max;
  if (!hasDomain_ || options_.snap) {
    hasDomain_ = true;
    frame_.min = next.min;
    frame_.max = next.max;
    return;
  }
  // Grow at once so the line is never clipped; shrink and shift eased.
  const double f = frameFactor(0.18, dt);
  frame_.min = low < frame_.min ? std::min(next.min, low) : frame_.min + (next.min - frame_.min) * f;
  frame_.max = high > frame_.max ? std::max(next.max, high) : frame_.max + (next.max - frame_.max) * f;
  const double snap = 2 * halfRange(next.min, next.max) * 1e-4;
  if (!(std::fabs(frame_.min - next.min) > snap)) frame_.min = next.min;
  if (!(std::fabs(frame_.max - next.max) > snap)) frame_.max = next.max;
  if (!(frame_.max > frame_.min)) {
    frame_.min = next.min;
    frame_.max = next.max;
  }
  frame_.settling = frame_.settling || frame_.min != next.min || frame_.max != next.max;
}

double LiveLine::revealY(double x, double y) const {
  if (frame_.dataOpacity >= 1) return y;
  return std::lerp(waveY(x, loadingTime_), y, frame_.dataOpacity);
}

void LiveLine::stepCues(double real, double dt, const std::vector<SampleBuffer>& series) {
  // Momentum of the first series.
  int32_t momentum = 0;
  switch (options_.momentum) {
    case Momentum::Up:
      momentum = 1;
      break;
    case Momentum::Down:
      momentum = -1;
      break;
    case Momentum::Detect:
      if (!series.empty() && !heads_.empty() && heads_[0].last >= 0) {
        const SampleBuffer& buffer = series[0];
        const int64_t to = heads_[0].last;
        const int64_t from = std::max(buffer.first(), to - 19);
        double values[20];
        int64_t n = 0;
        for (int64_t index = from; index <= to; index++) values[n++] = buffer.unchecked(index);
        momentum = detectMomentum(values, n);
      }
      break;
    default:
      break;
  }
  frame_.momentum = momentum;
  const bool cues = options_.momentum != Momentum::Off;
  const double up = cues && momentum > 0 ? 1 : 0;
  const double down = cues && momentum < 0 ? 1 : 0;
  if (options_.snap) {
    frame_.arrowUp = up;
    frame_.arrowDown = down;
    frame_.tint = cues ? momentum : 0;
    frame_.chevron0 = frame_.chevron1 = 0.8;
  } else {
    // The old direction fades out completely before the new one fades in.
    auto approach = [&](double& opacity, double target, double other) {
      if (target < opacity) {
        opacity -= opacity * frameFactor(0.08, dt);
        if (opacity < 0.01) opacity = 0;
      } else if (target > opacity && other < 0.02) {
        opacity += (1 - opacity) * frameFactor(0.08, dt);
        if (opacity > 0.99) opacity = 1;
      }
    };
    approach(frame_.arrowUp, up, frame_.arrowDown);
    approach(frame_.arrowDown, down, frame_.arrowUp);
    const double tint = cues ? momentum : 0;
    frame_.tint += (tint - frame_.tint) * frameFactor(0.12, dt);
    if (std::fabs(frame_.tint - tint) < 0.005) frame_.tint = tint;
    frame_.chevron0 = chevronLevel(real, 0);
    frame_.chevron1 = chevronLevel(real, 1);
    frame_.settling = frame_.settling || frame_.arrowUp != up || frame_.arrowDown != down || frame_.tint != tint;
  }

  frame_.pulse = options_.pulse && !options_.snap && !options_.paused && frame_.hasHead ? pulseProgress(real) : -1;

  // The badge follows the first series' head, a little behind it.
  const double head = heads_.empty() ? kNaN : heads_[0].display;
  if (!std::isfinite(head)) {
    frame_.badge = kNaN;
  } else if (!std::isfinite(frame_.badge) || options_.snap) {
    frame_.badge = head;
  } else {
    frame_.badge += (head - frame_.badge) * frameFactor(0.35, dt);
    const double range = 2 * halfRange(frame_.min, frame_.max);
    if (!(std::fabs(head - frame_.badge) > range * 0.0005)) frame_.badge = head;
    frame_.settling = frame_.settling || frame_.badge != head;
  }
  frame_.settling = frame_.settling || (!options_.paused && lag_ > 0) || windowFrom_ != windowTo_;
}

}  // namespace kitchart
