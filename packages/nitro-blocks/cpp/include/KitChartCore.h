// The chart core's C interface: one session per chart, shared by the JavaScript `ChartSamplesStore`
// that fills it and the native view that draws it. Swift calls it directly and the Android host
// through JNI (`android/jni/KitChartCoreJni.cpp`).
//
// Threading: a session is not synchronized. Every call that reads or writes it must come from the
// thread that created it. NitroUI runs JavaScript on the main (UI) thread on both platforms, so the
// store (JavaScript) and the view (UI) share that thread. Only the registry calls (`retain`,
// `release`, `id`, `acquire`) are safe from any thread. `kc_chart_cross_thread_calls` counts calls
// that broke the rule, so tests and benchmarks can prove it holds.
#pragma once

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct KCChart KCChart;

typedef struct KCConfig {
  int32_t seriesCount;
  /// Samples kept per series; 0 keeps every replaced sample.
  int64_t capacity;
  /// 0 monotone, 1 linear, 2 step.
  int32_t curve;
  /// 0 auto, 1 LTTB, 2 min/max, 3 none.
  int32_t reduction;
  /// 1 uses the live domain policy: grow at once, shrink slowly.
  int32_t live;
  int32_t includeZero;
  int32_t nice;
  double tickCount;
  /// Fixed domain bounds; NaN follows the data.
  double fixedMin;
  double fixedMax;
} KCConfig;

/// What the plot shows. `start` is the absolute sample index at the left edge, `span` the samples
/// across the width, `min`…`max` the value domain and `pixels` the width in physical pixels.
typedef struct KCView {
  double start;
  double span;
  double min;
  double max;
  double pixels;
} KCView;

/// A new session with one reference.
KCChart* kc_chart_create(void);
/// Sessions are shared by the JavaScript store that fills them and the view that draws them.
void kc_chart_retain(KCChart* chart);
/// Drops a reference; the last one frees the session.
void kc_chart_release(KCChart* chart);
/// Same as `kc_chart_release`.
void kc_chart_destroy(KCChart* chart);
/// A small id for the session, exact in a JavaScript number (pointers are not: Android tags
/// their top byte). Valid while the session lives.
int64_t kc_chart_id(const KCChart* chart);
/// The live session with this id, with a new reference the caller releases; NULL when gone.
KCChart* kc_chart_acquire(int64_t id);
/// Calls into any session from a thread other than the one that created it, since launch.
int64_t kc_chart_cross_thread_calls(void);
void kc_chart_configure(KCChart* chart, const KCConfig* config);

/// Keeps the newest `capacity` samples per series (0 keeps all), leaving the rest of the setup.
void kc_chart_set_capacity(KCChart* chart, int64_t capacity);
/// Replaces a series with `count` samples at indexes 0…count-1.
void kc_chart_replace(KCChart* chart, int32_t series, const double* values, int64_t count);
/// Appends samples after the newest one; with a capacity the oldest fall out.
void kc_chart_append(KCChart* chart, int32_t series, const double* values, int64_t count);

int64_t kc_chart_revision(const KCChart* chart);
/// Absolute index of the oldest kept sample, or 0.
int64_t kc_chart_first_index(const KCChart* chart);
/// Absolute index of the newest sample, or -1.
int64_t kc_chart_last_index(const KCChart* chart);
/// The sample at an absolute index, NaN when it is missing or not kept.
double kc_chart_value(const KCChart* chart, int32_t series, int64_t index);

/// The value domain the data asks for.
void kc_chart_domain(const KCChart* chart, double* min, double* max);
/// Copies up to `capacity` ticks of the domain into `out`; returns how many there are.
int32_t kc_chart_ticks(const KCChart* chart, double* out, int32_t capacity);

/// Builds one series' path data for `view` and returns it: `PATH_MOVE x y`, `PATH_CUBIC c1x c1y
/// c2x c2y x y` and `PATH_LINE x y` in the unit square. The memory stays valid until the next
/// build of that series.
const float* kc_chart_build(KCChart* chart, int32_t series, const KCView* view, int32_t* length);
/// The path data of the series' latest build, without building again.
const float* kc_chart_last_path(const KCChart* chart, int32_t series, int32_t* length);
/// The kept absolute index nearest to unit x, or -1.
int64_t kc_chart_nearest(const KCChart* chart, const KCView* view, double unitX);

/// The chart clock: seconds since the Unix epoch, the scale of JavaScript's `Date.now() / 1000`.
/// Samples appended without times are stamped with it, and a live line scrolls by it.
double kc_chart_now(void);
/// Grows or shrinks the series a session holds (1…64), keeping the samples of those that stay.
void kc_chart_set_series_count(KCChart* chart, int32_t count);
/// Seconds between samples a replace without times backfills: they end now, one spacing apart.
void kc_chart_set_spacing(KCChart* chart, double seconds);
/// Appends samples with their own times (chart-clock seconds, sorted; an earlier time takes the
/// newest one's).
void kc_chart_append_at(KCChart* chart, int32_t series, const double* times, const double* values, int64_t count);
/// Replaces a series with samples at their own times.
void kc_chart_replace_at(KCChart* chart, int32_t series, const double* times, const double* values, int64_t count);
/// The time of the sample at an absolute index, NaN when it is not kept.
double kc_chart_time(const KCChart* chart, int32_t series, int64_t index);
/// Ticks of any min…max, as `kc_chart_ticks` makes them for the session's domain.
int32_t kc_chart_ticks_of(double min, double max, double count, double* out, int32_t capacity);

/// How a live line moves. See `kitchart::LiveOptions`.
typedef struct KCLiveConfig {
  /// Seconds of history left of the head.
  double window;
  /// Base share of the gap the head covers per 60 Hz frame, 0…1.
  double smoothing;
  int32_t exaggerate;
  /// Reduced motion: everything lands at once and nothing loops.
  int32_t snap;
  int32_t paused;
  /// 0 off, 1 detect, 2 up, 3 down, 4 flat.
  int32_t momentum;
  int32_t pulse;
  int32_t loading;
  uint32_t hiddenSeries;
} KCLiveConfig;

/// One live frame, computed once per display frame by `kc_chart_live_step`.
typedef struct KCLiveFrame {
  double now;
  double window;
  double min;
  double max;
  double targetMin;
  double targetMax;
  int32_t momentum;
  int32_t settling;
  int32_t hasHead;
  double tint;
  double arrowUp;
  double arrowDown;
  double chevron0;
  double chevron1;
  /// Pulse ring progress 0…1, or -1 for none.
  double pulse;
  /// The value the badge shows its position for: the first head, eased.
  double badge;
  double dataOpacity;
} KCLiveFrame;

void kc_chart_live_configure(KCChart* chart, const KCLiveConfig* config);
/// Advances the live line to `now` (chart clock) and writes the frame.
void kc_chart_live_step(KCChart* chart, double now, KCLiveFrame* frame);
/// Builds one series of a live line for the latest step, with the head at unit x `headX`: samples
/// at their times, then the head as the path's final vertex. `head` receives that vertex (x, y) in
/// the unit square, bit for bit the path's last two numbers; NaN when the series has no head.
const float* kc_chart_build_live(KCChart* chart, int32_t series, double headX, double pixels, int32_t* length,
                                 float* head);
/// The head value of a series, NaN when it has none.
double kc_chart_live_head(const KCChart* chart, int32_t series);
/// The chart-clock time at unit x of a live line with its head at `headX`.
double kc_chart_live_time_at(const KCChart* chart, double unitX, double headX);
/// Unit y where the series' latest built path crosses unit x, NaN outside it.
double kc_chart_path_y(const KCChart* chart, int32_t series, double unitX);
/// Path data of the loading placeholder at chart-clock `time`; valid until the next call.
const float* kc_chart_placeholder(KCChart* chart, double time, int32_t* length);

/// Summaries of `count` equal ranges of from…to: `out` receives min, max and mean per bin and
/// `indexes` the index of each bin's largest sample. Both need room for `count` bins.
int32_t kc_chart_bins(const KCChart* chart, int32_t series, int64_t from, int64_t to, int32_t count, double* out,
                      int64_t* indexes);

#ifdef __cplusplus
}
#endif
