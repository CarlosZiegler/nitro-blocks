// The live line follows Liveline by Benji Taylor (https://github.com/benjitaylor/liveline), MIT
// licensed. Its notice is in src/components/live-line/LICENSE.liveline.
// The clock-driven state of a live line, shared by the iOS and Android hosts: where the head is, how
// its value eases toward the newest sample, the value domain on screen, the scroll window, the
// momentum cues and the pulse. One `step` per display frame computes all of it once; the host then
// builds the path with the head as its last vertex and places the dot, ring, arrows and badge from
// the same numbers, so nothing at the tip can drift from the line.
#pragma once

#include <cstdint>
#include <deque>
#include <vector>

#include "ChartMath.hpp"

namespace kitchart {

class SampleBuffer;

/// The chart clock: seconds since the Unix epoch, the same scale as JavaScript's `Date.now() / 1000`.
double chartNow();

/// Unit y of `value` in min…max, 0 at the top. Works on halves so a domain near the limits of a
/// double (such as -1e308…1e308) stays finite; 0.5 when the range is empty or not finite.
double unitYOf(double value, double min, double max);
/// The value at unit y in min…max, the inverse of `unitYOf`.
double valueAtUnitY(double unitY, double min, double max);

/// How far an exponential approach that covers `rate` of the gap per 60 Hz frame moves in `dt`
/// seconds: the same motion at 60, 90 or 120 Hz. `dt` is capped at 50 ms.
double frameFactor(double rate, double dt);

/// The head's speed for a gap: `smoothing` plus up to 0.2 more for moves that are small next to the
/// visible range, so small changes settle in about ten frames and large jumps glide.
double headRate(double smoothing, double gap, double range);

/// -1, 0 or 1 from the newest samples (oldest first): over the last 20, the change across the last
/// 5 against the range of the 20. 0 below 5 samples or within 12 % of the range.
int32_t detectMomentum(const double* values, int64_t count);

/// Pulse ring progress at `time`: every 1.5 s the ring grows for 0.9 s, so 0…1 then -1 (none).
double pulseProgress(double time);

/// Opacity of one of the two momentum chevrons at `time`, a wave that runs from the dot outward.
double chevronLevel(double time, int32_t chevron);

/// Unit y where encoded path data crosses unit x: the segment holding x, solved along its curve.
/// NaN when x is outside the path.
double pathYAt(const std::vector<float>& path, double unitX);

/// Path data of the loading placeholder at `time`: a slow wave across the unit square.
void placeholderPath(double time, std::vector<float>& out);

enum class Momentum : int32_t { Off = 0, Detect = 1, Up = 2, Down = 3, Flat = 4 };

struct LiveOptions {
  /// Seconds of history left of the head.
  double window = 30;
  /// Base share of the gap the head covers per 60 Hz frame.
  double smoothing = 0.08;
  /// A tight value range that makes small moves visible.
  bool exaggerate = false;
  /// Reduced motion: values, the domain and the window land at once; nothing loops.
  bool snap = false;
  /// The scroll stops; samples keep arriving and the view catches up on resume.
  bool paused = false;
  Momentum momentum = Momentum::Off;
  bool pulse = true;
  bool loading = false;
  uint32_t hiddenSeries = 0;
  double tickCount = 4;
  double fixedMin = __builtin_nan("");
  double fixedMax = __builtin_nan("");
};

/// What one step computed, read by the host to draw the frame.
struct LiveFrame {
  /// The time at the head, in chart-clock seconds; behind the real time while paused or catching up.
  double now = 0;
  /// Seconds shown left of the head, easing after a window change.
  double window = 30;
  /// The value domain on screen and the one it eases toward.
  double min = 0;
  double max = 1;
  double targetMin = 0;
  double targetMax = 1;
  /// -1 falling, 0 flat, 1 rising.
  int32_t momentum = 0;
  /// The momentum color mix, -1 (falling color) … 1 (rising color).
  double tint = 0;
  /// Opacity of the rising and falling arrows: one fades out before the other fades in.
  double arrowUp = 0;
  double arrowDown = 0;
  /// The cascade level of each chevron, multiplied into the arrow opacity.
  double chevron0 = 1;
  double chevron1 = 1;
  /// Pulse ring progress 0…1, or -1 for no ring.
  double pulse = -1;
  /// The first series' head value the badge follows, eased behind the head.
  double badge = __builtin_nan("");
  /// Progress from the loading wave to the data, 0…1.
  double dataOpacity = 1;
  /// Whether anything besides the scroll is still moving.
  bool settling = false;
  /// Whether any series has a head to draw.
  bool hasHead = false;
};

class LiveLine {
 public:
  void configure(const LiveOptions& options);
  const LiveOptions& options() const { return options_; }
  const LiveFrame& frame() const { return frame_; }

  /// Advances every series to the real time `now` (chart clock seconds).
  void step(double now, const std::vector<SampleBuffer>& series);
  /// New samples arrived in a series: they start at the head's value and ease to their own.
  void arrived(int32_t series, const SampleBuffer& buffer, int64_t count);
  /// A series was replaced: its head lands on the new data at once.
  void reset(int32_t series);

  /// The drawn value of a sample: eased while it is among the newest, exact after.
  double shown(int32_t series, int64_t index, double value) const;
  /// The head value of a series, NaN when it has nothing visible.
  double head(int32_t series) const;
  /// The newest sample of a series at or before the head's time, -1 when there is none.
  int64_t lastVisible(int32_t series) const;
  /// Unit x of a chart-clock time with the head at unit x `headX`.
  double unitX(double time, double headX) const;
  /// The chart-clock time at unit x with the head at unit x `headX`.
  double timeAt(double unitX, double headX) const;
  /// Blends a rendered y coordinate from the last loading wave into the data.
  double revealY(double x, double y) const;

 private:
  struct Tail {
    int64_t index;
    double shown;
  };
  struct Head {
    double display = __builtin_nan("");
    double target = __builtin_nan("");
    int64_t last = -1;
    std::deque<Tail> tail;
  };
  void resize(size_t count);
  void stepHeads(double dt, const std::vector<SampleBuffer>& series);
  void stepDomain(double dt, const std::vector<SampleBuffer>& series);
  void stepCues(double real, double dt, const std::vector<SampleBuffer>& series);

  LiveOptions options_;
  LiveFrame frame_;
  std::vector<Head> heads_;
  double lastReal_ = __builtin_nan("");
  bool wasPaused_ = false;
  /// How far the head's time trails the real time: grows while paused, eases to 0 after.
  double lag_ = 0;
  double windowFrom_ = 30;
  double windowTo_ = 30;
  double windowSince_ = __builtin_nan("");
  bool hasDomain_ = false;
  bool showingLoading_ = false;
  double loadingTime_ = 0;
  double revealSince_ = __builtin_nan("");
  Domain target_;
};

}  // namespace kitchart
