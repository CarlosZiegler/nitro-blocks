#include "include/KitChartCore.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <mutex>
#include <thread>
#include <unordered_map>
#include <vector>

#include "chart/ChartSession.hpp"

struct KCChart {
  std::atomic<int32_t> references{1};
  int64_t id = 0;
  /// The thread every session call must come from (see the header).
  std::thread::id owner = std::this_thread::get_id();
  kitchart::Session session;
  std::vector<double> summaries;
  std::vector<int64_t> indexes;
  std::vector<float> placeholder;
};

namespace {
std::mutex registryLock;
std::unordered_map<int64_t, KCChart*>& registry() {
  static auto* sessions = new std::unordered_map<int64_t, KCChart*>();
  return *sessions;
}
int64_t nextId = 0;
std::atomic<int64_t> crossThreadCalls{0};

/// Counts a call from the wrong thread. Debug builds stop there, so the mistake shows at once.
inline void checkThread(const KCChart* chart) {
  if (chart == nullptr || chart->owner == std::this_thread::get_id()) return;
  crossThreadCalls.fetch_add(1, std::memory_order_relaxed);
#ifdef DEBUG
  __builtin_trap();
#endif
}

kitchart::View toView(const KCView* view) {
  return {view->start, view->span, view->min, view->max, view->pixels};
}
}  // namespace

extern "C" {

KCChart* kc_chart_create(void) {
  auto* chart = new KCChart();
  chart->session.configure({});
  std::lock_guard<std::mutex> lock(registryLock);
  chart->id = ++nextId;
  registry()[chart->id] = chart;
  return chart;
}

int64_t kc_chart_cross_thread_calls(void) { return crossThreadCalls.load(std::memory_order_relaxed); }

int64_t kc_chart_id(const KCChart* chart) { return chart ? chart->id : 0; }

KCChart* kc_chart_acquire(int64_t id) {
  std::lock_guard<std::mutex> lock(registryLock);
  const auto found = registry().find(id);
  if (found == registry().end()) return nullptr;
  found->second->references.fetch_add(1, std::memory_order_relaxed);
  return found->second;
}

void kc_chart_retain(KCChart* chart) {
  if (chart) chart->references.fetch_add(1, std::memory_order_relaxed);
}

void kc_chart_release(KCChart* chart) {
  if (!chart) return;
  std::lock_guard<std::mutex> lock(registryLock);
  if (chart->references.fetch_sub(1, std::memory_order_acq_rel) != 1) return;
  registry().erase(chart->id);
  delete chart;
}

void kc_chart_destroy(KCChart* chart) { kc_chart_release(chart); }

void kc_chart_configure(KCChart* chart, const KCConfig* config) {
  checkThread(chart);
  if (!chart || !config) return;
  kitchart::SessionConfig next;
  next.seriesCount = std::max(config->seriesCount, 1);
  next.capacity = std::max<int64_t>(config->capacity, 0);
  next.curve = static_cast<kitchart::Curve>(std::clamp(config->curve, 0, 2));
  next.reduction = static_cast<kitchart::Reduction>(std::clamp(config->reduction, 0, 3));
  next.live = config->live != 0;
  next.domain.includeZero = config->includeZero != 0;
  next.domain.nice = config->nice != 0;
  next.domain.tickCount = config->tickCount > 0 ? config->tickCount : 4;
  next.domain.fixedMin = config->fixedMin;
  next.domain.fixedMax = config->fixedMax;
  chart->session.configure(next);
}

void kc_chart_set_capacity(KCChart* chart, int64_t capacity) {
  checkThread(chart);
  if (chart) chart->session.setCapacity(capacity);
}

void kc_chart_replace(KCChart* chart, int32_t series, const double* values, int64_t count) {
  checkThread(chart);
  if (chart && (values || count == 0)) chart->session.replace(series, values, std::max<int64_t>(count, 0));
}

void kc_chart_append(KCChart* chart, int32_t series, const double* values, int64_t count) {
  checkThread(chart);
  if (chart && values) chart->session.append(series, values, count);
}

int64_t kc_chart_revision(const KCChart* chart) {
  checkThread(chart);
  return chart ? chart->session.revision() : 0;
}

int64_t kc_chart_first_index(const KCChart* chart) {
  checkThread(chart);
  return chart ? chart->session.firstIndex() : 0;
}

int64_t kc_chart_last_index(const KCChart* chart) {
  checkThread(chart);
  return chart ? chart->session.lastIndex() : -1;
}

double kc_chart_value(const KCChart* chart, int32_t series, int64_t index) {
  checkThread(chart);
  return chart ? chart->session.value(series, index) : NAN;
}

void kc_chart_domain(const KCChart* chart, double* min, double* max) {
  checkThread(chart);
  if (!chart) return;
  const kitchart::Domain domain = chart->session.domain();
  if (min) *min = domain.min;
  if (max) *max = domain.max;
}

int32_t kc_chart_ticks(const KCChart* chart, double* out, int32_t capacity) {
  checkThread(chart);
  if (!chart) return 0;
  const auto& ticks = chart->session.ticks();
  const auto count = static_cast<int32_t>(ticks.size());
  if (out) std::copy_n(ticks.begin(), std::min(count, std::max(capacity, 0)), out);
  return count;
}

const float* kc_chart_build(KCChart* chart, int32_t series, const KCView* view, int32_t* length) {
  checkThread(chart);
  if (!chart || !view) {
    if (length) *length = 0;
    return nullptr;
  }
  const auto& path = chart->session.build(series, toView(view));
  if (length) *length = static_cast<int32_t>(path.size());
  return path.data();
}

const float* kc_chart_last_path(const KCChart* chart, int32_t series, int32_t* length) {
  checkThread(chart);
  if (!chart) {
    if (length) *length = 0;
    return nullptr;
  }
  const auto& path = chart->session.lastPath(series);
  if (length) *length = static_cast<int32_t>(path.size());
  return path.data();
}

int64_t kc_chart_nearest(const KCChart* chart, const KCView* view, double unitX) {
  checkThread(chart);
  if (!chart || !view) return -1;
  return chart->session.nearest(toView(view), unitX);
}

double kc_chart_now(void) { return kitchart::chartNow(); }

void kc_chart_set_series_count(KCChart* chart, int32_t count) {
  checkThread(chart);
  if (chart) chart->session.setSeriesCount(count);
}

void kc_chart_set_spacing(KCChart* chart, double seconds) {
  checkThread(chart);
  if (chart) chart->session.setSpacing(seconds);
}

void kc_chart_append_at(KCChart* chart, int32_t series, const double* times, const double* values, int64_t count) {
  checkThread(chart);
  if (chart && values && times) chart->session.append(series, values, count, times);
}

void kc_chart_replace_at(KCChart* chart, int32_t series, const double* times, const double* values, int64_t count) {
  checkThread(chart);
  if (chart && ((values && times) || count == 0)) {
    chart->session.replace(series, values, std::max<int64_t>(count, 0), count > 0 ? times : nullptr);
  }
}

double kc_chart_time(const KCChart* chart, int32_t series, int64_t index) {
  checkThread(chart);
  if (!chart || series < 0 || series >= chart->session.seriesCount()) return NAN;
  const auto& buffer = chart->session.series(series);
  if (index < buffer.first() || index >= buffer.total()) return NAN;
  return buffer.time(index);
}

int32_t kc_chart_ticks_of(double min, double max, double count, double* out, int32_t capacity) {
  const auto values = kitchart::ticks(min, max, count > 0 ? count : 4);
  const auto total = static_cast<int32_t>(values.size());
  if (out) std::copy_n(values.begin(), std::min(total, std::max(capacity, 0)), out);
  return total;
}

void kc_chart_live_configure(KCChart* chart, const KCLiveConfig* config) {
  checkThread(chart);
  if (!chart || !config) return;
  kitchart::LiveOptions options;
  options.window = config->window;
  options.smoothing = config->smoothing;
  options.exaggerate = config->exaggerate != 0;
  options.snap = config->snap != 0;
  options.paused = config->paused != 0;
  options.momentum = static_cast<kitchart::Momentum>(std::clamp(config->momentum, 0, 4));
  options.pulse = config->pulse != 0;
  options.loading = config->loading != 0;
  options.hiddenSeries = config->hiddenSeries;
  const auto& session = chart->session.config();
  options.tickCount = session.domain.tickCount;
  options.fixedMin = session.domain.fixedMin;
  options.fixedMax = session.domain.fixedMax;
  chart->session.live().configure(options);
}

void kc_chart_live_step(KCChart* chart, double now, KCLiveFrame* out) {
  checkThread(chart);
  if (!chart) return;
  chart->session.stepLive(now);
  if (!out) return;
  const kitchart::LiveFrame& frame = chart->session.live().frame();
  out->now = frame.now;
  out->window = frame.window;
  out->min = frame.min;
  out->max = frame.max;
  out->targetMin = frame.targetMin;
  out->targetMax = frame.targetMax;
  out->momentum = frame.momentum;
  out->settling = frame.settling ? 1 : 0;
  out->hasHead = frame.hasHead ? 1 : 0;
  out->tint = frame.tint;
  out->arrowUp = frame.arrowUp;
  out->arrowDown = frame.arrowDown;
  out->chevron0 = frame.chevron0;
  out->chevron1 = frame.chevron1;
  out->pulse = frame.pulse;
  out->badge = frame.badge;
  out->dataOpacity = frame.dataOpacity;
}

const float* kc_chart_build_live(KCChart* chart, int32_t series, double headX, double pixels, int32_t* length,
                                 float* head) {
  checkThread(chart);
  if (head) head[0] = head[1] = NAN;
  if (!chart) {
    if (length) *length = 0;
    return nullptr;
  }
  const auto& path = chart->session.buildLive(series, headX, pixels);
  if (length) *length = static_cast<int32_t>(path.size());
  // The head is the last vertex: the path's final two numbers.
  if (head && path.size() >= 3) {
    head[0] = path[path.size() - 2];
    head[1] = path[path.size() - 1];
  }
  return path.data();
}

double kc_chart_live_head(const KCChart* chart, int32_t series) {
  checkThread(chart);
  return chart ? chart->session.live().head(series) : NAN;
}

double kc_chart_live_time_at(const KCChart* chart, double unitX, double headX) {
  checkThread(chart);
  return chart ? chart->session.live().timeAt(unitX, headX) : NAN;
}

double kc_chart_path_y(const KCChart* chart, int32_t series, double unitX) {
  checkThread(chart);
  return chart ? kitchart::pathYAt(chart->session.lastPath(series), unitX) : NAN;
}

const float* kc_chart_placeholder(KCChart* chart, double time, int32_t* length) {
  checkThread(chart);
  if (!chart) {
    if (length) *length = 0;
    return nullptr;
  }
  kitchart::placeholderPath(time, chart->placeholder);
  if (length) *length = static_cast<int32_t>(chart->placeholder.size());
  return chart->placeholder.data();
}

int32_t kc_chart_bins(const KCChart* chart, int32_t series, int64_t from, int64_t to, int32_t count, double* out,
                      int64_t* indexes) {
  checkThread(chart);
  if (!chart) return 0;
  auto* mutableChart = const_cast<KCChart*>(chart);
  const int32_t bins =
      chart->session.bins(series, from, to, count, mutableChart->summaries, mutableChart->indexes);
  if (out) std::copy(mutableChart->summaries.begin(), mutableChart->summaries.end(), out);
  if (indexes) std::copy(mutableChart->indexes.begin(), mutableChart->indexes.end(), indexes);
  return bins;
}

}  // extern "C"
