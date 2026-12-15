// The data a chart host owns: samples per series, appended or replaced in batches, and the
// screen-sized geometry built from them. One session per native chart view, used on the main thread.
#pragma once

#include <cstdint>
#include <deque>
#include <vector>

#include "ChartLive.hpp"
#include "ChartMath.hpp"

namespace kitchart {

/// Samples of one series at consecutive absolute indexes, each with the time it belongs to. With a
/// capacity, the oldest samples fall out as new ones arrive (a ring buffer); without one, it keeps
/// everything it is given. Times never decrease: a sample stamped before the newest one takes the
/// newest one's time.
class SampleBuffer {
 public:
  void setCapacity(int64_t capacity);
  /// `times` may be null: every sample then gets NaN, which only live charts read.
  void replace(const double* values, const double* times, int64_t count);
  void append(const double* values, const double* times, int64_t count);
  void clear();

  int64_t size() const { return size_; }
  /// Absolute index of the oldest kept sample.
  int64_t first() const { return total_ - size_; }
  /// Samples ever added, including dropped ones: one past the newest absolute index.
  int64_t total() const { return total_; }
  /// Sample at an absolute index; NaN outside the kept range.
  double at(int64_t index) const;
  /// Whether any kept sample is finite.
  bool hasFinite() const { return !lows_.empty(); }
  /// The lowest and highest kept finite samples, in amortized constant time per append.
  double lowest() const { return unchecked(lows_.front()); }
  double highest() const { return unchecked(highs_.front()); }
  /// Sample at an absolute index the caller knows is kept.
  double unchecked(int64_t index) const { return data_[slot(index)]; }
  /// The time of a kept sample, in seconds of the chart clock (`kc_chart_now`).
  double time(int64_t index) const { return times_[slot(index)]; }
  /// The newest sample's time, NaN when empty.
  double lastTime() const;
  /// The first kept index whose time is at or after `time`; `total()` when there is none.
  int64_t firstAtOrAfter(double time) const;

 private:
  size_t slot(int64_t index) const {
    const int64_t offset = index - (total_ - size_);
    if (capacity_ == 0) return static_cast<size_t>(offset);
    return static_cast<size_t>((head_ + offset) % capacity_);
  }
  void track(int64_t index, double value);
  void dropEvicted();
  void rebuildExtremes();

  std::vector<double> data_;
  std::vector<double> times_;
  /// Monotonic queues of absolute indexes: the front is the window's lowest (or highest) sample.
  std::deque<int64_t> lows_;
  std::deque<int64_t> highs_;
  int64_t capacity_ = 0;
  int64_t head_ = 0;
  int64_t size_ = 0;
  int64_t total_ = 0;
};

struct SessionConfig {
  int32_t seriesCount = 1;
  /// Samples kept per series; 0 keeps every replaced sample.
  int64_t capacity = 0;
  Curve curve = Curve::Monotone;
  Reduction reduction = Reduction::Auto;
  /// The live domain policy: grow at once, shrink slowly.
  bool live = false;
  DomainOptions domain;
};

/// What the plot shows: `start` is the absolute index at the left edge, `span` the samples across
/// the width, `min`…`max` the value domain, `pixels` the width in physical pixels.
struct View {
  double start = 0;
  double span = 1;
  double min = 0;
  double max = 1;
  double pixels = 300;
};

class Session {
 public:
  void configure(const SessionConfig& config);
  /// Changes how many samples each series keeps, keeping the newest, without touching the rest of
  /// the configuration. The JavaScript store sets it at creation, before any view adopts it.
  void setCapacity(int64_t capacity);
  const SessionConfig& config() const { return config_; }

  /// Grows or shrinks the series a store holds, keeping the samples of the ones that stay.
  void setSeriesCount(int32_t count);
  /// Seconds between backfilled samples: a replace without times ends at now and steps back by it.
  void setSpacing(double seconds);

  /// Without `times`, samples are stamped on arrival (see `stamp`).
  void replace(int32_t series, const double* values, int64_t count, const double* times = nullptr);
  void append(int32_t series, const double* values, int64_t count, const double* times = nullptr);

  int32_t seriesCount() const { return static_cast<int32_t>(series_.size()); }
  const SampleBuffer& series(int32_t index) const { return series_[static_cast<size_t>(index)]; }
  /// Absolute index of the oldest kept sample over every series, or 0 when empty.
  int64_t firstIndex() const;
  /// Absolute index of the newest sample over every series, or -1 when empty.
  int64_t lastIndex() const;
  double value(int32_t series, int64_t index) const;
  /// Increments whenever samples change.
  int64_t revision() const { return revision_; }

  /// The value domain the data asks for, after the latest change.
  Domain domain() const { return domain_; }
  /// Ticks of `domain()`.
  const std::vector<double>& ticks() const { return ticks_; }

  /// Path data of one series for `view`, reduced to its pixels. The buffer is reused.
  const std::vector<float>& build(int32_t series, const View& view);
  /// The latest build of a series.
  const std::vector<float>& lastPath(int32_t series) const;
  /// The kept absolute index nearest to unit x in `view`, or -1 when there are no samples.
  int64_t nearest(const View& view, double unitX) const;

  /// The live line: its clock, heads and eased domain (see `ChartLive.hpp`).
  LiveLine& live() { return live_; }
  const LiveLine& live() const { return live_; }
  /// Advances the live line to the real time `now`.
  void stepLive(double now) { live_.step(now, series_); }
  /// Path data of one series of a live line for the latest `live().step`: samples at their times
  /// up to the head, then the head itself as the last vertex. `headX` is the head's unit x.
  const std::vector<float>& buildLive(int32_t series, double headX, double pixels);

  /// Summaries of `bins` equal ranges of from…to for one series: min, max, mean and the index of
  /// the largest sample per bin. Spoken by VoiceOver and TalkBack instead of every sample.
  int32_t bins(int32_t series, int64_t from, int64_t to, int32_t count, std::vector<double>& summaries,
               std::vector<int64_t>& indexes) const;

 private:
  void updateDomain();
  /// Times for `count` samples arriving now after the series' newest one.
  void stamp(int32_t series, int64_t count, bool replacing, std::vector<double>& out) const;

  SessionConfig config_;
  std::vector<SampleBuffer> series_;
  std::vector<std::vector<float>> paths_;
  std::vector<int64_t> kept_;
  std::vector<double> xs_;
  std::vector<double> ys_;
  std::vector<double> tangents_;
  Domain domain_;
  bool hasDomain_ = false;
  std::vector<double> ticks_;
  int64_t revision_ = 0;
  double spacing_ = 1;
  std::vector<double> stamps_;
  LiveLine live_;
};

}  // namespace kitchart
