#include "ChartSession.hpp"

#include <algorithm>
#include <cmath>
#include <limits>

namespace kitchart {

namespace {
constexpr double kNaN = std::numeric_limits<double>::quiet_NaN();
constexpr int64_t kMaxCapacity = 1 << 24;
}  // namespace

// MARK: SampleBuffer

void SampleBuffer::setCapacity(int64_t capacity) {
  const int64_t next = std::clamp<int64_t>(capacity, 0, kMaxCapacity);
  if (next == capacity_) return;
  // Keep the newest samples in order when the window changes.
  std::vector<double> kept;
  std::vector<double> keptTimes;
  const int64_t keep = next == 0 ? size_ : std::min(size_, next);
  kept.reserve(static_cast<size_t>(keep));
  keptTimes.reserve(static_cast<size_t>(keep));
  for (int64_t index = total_ - keep; index < total_; index++) {
    kept.push_back(unchecked(index));
    keptTimes.push_back(time(index));
  }
  capacity_ = next;
  head_ = 0;
  size_ = keep;
  data_ = std::move(kept);
  times_ = std::move(keptTimes);
  if (capacity_ > 0) {
    data_.resize(static_cast<size_t>(capacity_));
    times_.resize(static_cast<size_t>(capacity_), kNaN);
  }
  rebuildExtremes();
}

void SampleBuffer::track(int64_t index, double value) {
  if (!std::isfinite(value)) return;
  while (!lows_.empty() && unchecked(lows_.back()) >= value) lows_.pop_back();
  lows_.push_back(index);
  while (!highs_.empty() && unchecked(highs_.back()) <= value) highs_.pop_back();
  highs_.push_back(index);
}

void SampleBuffer::dropEvicted() {
  const int64_t oldest = total_ - size_;
  while (!lows_.empty() && lows_.front() < oldest) lows_.pop_front();
  while (!highs_.empty() && highs_.front() < oldest) highs_.pop_front();
}

void SampleBuffer::rebuildExtremes() {
  lows_.clear();
  highs_.clear();
  for (int64_t index = total_ - size_; index < total_; index++) track(index, unchecked(index));
}

void SampleBuffer::replace(const double* values, const double* times, int64_t count) {
  // A new data set starts at index 0 again.
  clear();
  append(values, times, count);
}

void SampleBuffer::append(const double* values, const double* times, int64_t count) {
  if (count <= 0) return;
  // Times never go back: an early stamp takes the newest one's time.
  double floor = lastTime();
  auto stamp = [&](int64_t index) {
    double time = times ? times[index] : kNaN;
    if (std::isfinite(floor) && !(time >= floor)) time = floor;
    if (std::isfinite(time)) floor = time;
    return time;
  };
  if (capacity_ == 0) {
    data_.insert(data_.end(), values, values + count);
    for (int64_t index = 0; index < count; index++) {
      times_.push_back(stamp(index));
      track(total_ + index, values[index]);
    }
    size_ += count;
    total_ += count;
    return;
  }
  // Only the newest `capacity` samples of a large batch can survive.
  const int64_t skip = std::max<int64_t>(0, count - capacity_);
  total_ += skip;
  for (int64_t index = skip; index < count; index++) {
    const int64_t slot = (head_ + size_) % capacity_;
    data_[static_cast<size_t>(slot)] = values[index];
    times_[static_cast<size_t>(slot)] = stamp(index);
    if (size_ < capacity_) {
      size_++;
    } else {
      head_ = (head_ + 1) % capacity_;
    }
    total_++;
    // The slot is written before the oldest index leaves: evict first, then compare.
    dropEvicted();
    track(total_ - 1, values[index]);
  }
}

void SampleBuffer::clear() {
  head_ = 0;
  size_ = 0;
  total_ = 0;
  lows_.clear();
  highs_.clear();
  if (capacity_ == 0) {
    data_.clear();
    times_.clear();
  }
}

double SampleBuffer::at(int64_t index) const {
  if (index < total_ - size_ || index >= total_) return kNaN;
  return unchecked(index);
}

double SampleBuffer::lastTime() const { return size_ > 0 ? time(total_ - 1) : kNaN; }

int64_t SampleBuffer::firstAtOrAfter(double target) const {
  // Times are sorted; NaN times (a still chart's) count as before everything.
  int64_t low = total_ - size_;
  int64_t high = total_;
  while (low < high) {
    const int64_t middle = low + (high - low) / 2;
    if (time(middle) >= target) {
      high = middle;
    } else {
      low = middle + 1;
    }
  }
  return low;
}

// MARK: Session

void Session::configure(const SessionConfig& config) {
  const int32_t count = std::max(config.seriesCount, 1);
  config_ = config;
  config_.seriesCount = count;
  if (static_cast<int32_t>(series_.size()) != count) {
    series_.resize(static_cast<size_t>(count));
    paths_.resize(static_cast<size_t>(count));
  }
  for (auto& buffer : series_) buffer.setCapacity(config_.capacity);
  hasDomain_ = false;
  updateDomain();
  revision_++;
}

void Session::setCapacity(int64_t capacity) {
  config_.capacity = std::max<int64_t>(capacity, 0);
  for (auto& buffer : series_) buffer.setCapacity(config_.capacity);
  updateDomain();
  revision_++;
}

void Session::setSeriesCount(int32_t count) {
  const auto next = static_cast<size_t>(std::clamp(count, 1, 64));
  config_.seriesCount = static_cast<int32_t>(next);
  if (series_.size() == next) return;
  const size_t before = series_.size();
  series_.resize(next);
  paths_.resize(next);
  for (size_t index = before; index < next; index++) series_[index].setCapacity(config_.capacity);
  updateDomain();
  revision_++;
}

void Session::setSpacing(double seconds) {
  if (std::isfinite(seconds) && seconds > 0) spacing_ = seconds;
}

void Session::stamp(int32_t series, int64_t count, bool replacing, std::vector<double>& out) const {
  out.resize(static_cast<size_t>(std::max<int64_t>(count, 0)));
  const double now = chartNow();
  const double previous = replacing ? kNaN : series_[static_cast<size_t>(series)].lastTime();
  for (int64_t index = 0; index < count; index++) {
    // A batch arriving after a gap spreads over it; a first batch steps back by the spacing.
    out[static_cast<size_t>(index)] =
        std::isfinite(previous) && previous < now
            ? previous + (now - previous) * static_cast<double>(index + 1) / static_cast<double>(count)
            : now - static_cast<double>(count - 1 - index) * spacing_;
  }
}

void Session::replace(int32_t series, const double* values, int64_t count, const double* times) {
  if (series < 0 || series >= seriesCount()) return;
  if (!times) {
    stamp(series, count, true, stamps_);
    times = stamps_.data();
  }
  series_[static_cast<size_t>(series)].replace(values, times, count);
  live_.reset(series);
  // A new data set picks its own domain; a live one keeps easing from the current one.
  if (!config_.live) hasDomain_ = false;
  updateDomain();
  revision_++;
}

void Session::append(int32_t series, const double* values, int64_t count, const double* times) {
  if (series < 0 || series >= seriesCount() || count <= 0) return;
  if (!times) {
    stamp(series, count, false, stamps_);
    times = stamps_.data();
  }
  SampleBuffer& buffer = series_[static_cast<size_t>(series)];
  buffer.append(values, times, count);
  live_.arrived(series, buffer, count);
  updateDomain();
  revision_++;
}

int64_t Session::firstIndex() const {
  int64_t first = std::numeric_limits<int64_t>::max();
  for (const auto& buffer : series_) {
    if (buffer.size() > 0) first = std::min(first, buffer.first());
  }
  return first == std::numeric_limits<int64_t>::max() ? 0 : first;
}

int64_t Session::lastIndex() const {
  int64_t last = -1;
  for (const auto& buffer : series_) {
    if (buffer.size() > 0) last = std::max(last, buffer.total() - 1);
  }
  return last;
}

double Session::value(int32_t series, int64_t index) const {
  if (series < 0 || series >= seriesCount()) return kNaN;
  return series_[static_cast<size_t>(series)].at(index);
}

void Session::updateDomain() {
  double low = std::numeric_limits<double>::infinity();
  double high = -std::numeric_limits<double>::infinity();
  int64_t total = 0;
  // Constant time per series: each buffer keeps its extremes as samples come and go.
  for (const auto& buffer : series_) {
    if (!buffer.hasFinite()) continue;
    low = std::min(low, buffer.lowest());
    high = std::max(high, buffer.highest());
    total++;
  }
  const DomainOptions& options = config_.domain;
  if (config_.live) {
    Domain next = liveDomain(hasDomain_ ? &domain_ : nullptr, low, high, 0.1, 0.5, options.tickCount);
    if (std::isfinite(options.fixedMin)) next.min = options.fixedMin;
    if (std::isfinite(options.fixedMax)) next.max = options.fixedMax;
    if (!(next.max > next.min)) next.max = next.min + 1;
    domain_ = next;
  } else {
    // The extent stands in for every value: the domain only reads the finite minimum and maximum.
    const double extent[2] = {total ? low : kNaN, total ? high : kNaN};
    domain_ = valueDomain(extent, 2, options);
  }
  hasDomain_ = total > 0;
  ticks_ = kitchart::ticks(domain_.min, domain_.max, options.tickCount);
}

const std::vector<float>& Session::build(int32_t series, const View& view) {
  static const std::vector<float> empty;
  if (series < 0 || series >= seriesCount()) return empty;
  std::vector<float>& out = paths_[static_cast<size_t>(series)];
  out.clear();
  const SampleBuffer& buffer = series_[static_cast<size_t>(series)];
  if (buffer.size() == 0 || !(view.span > 0)) return out;
  const int64_t first = buffer.first();
  const int64_t last = buffer.total() - 1;
  const int64_t from = std::max(first, static_cast<int64_t>(std::floor(view.start)) - 1);
  const int64_t to = std::min(last, static_cast<int64_t>(std::ceil(view.start + view.span)) + 1);
  if (to < from) return out;
  const Reduction kind = chooseReduction(config_.reduction, to - from + 1, view.pixels);
  auto sample = [&buffer](int64_t index) { return buffer.unchecked(index); };
  auto emit = [&](int64_t a, int64_t b) {
    if (kind == Reduction::Lttb) {
      lttb(sample, a, b, bucketWidth(Reduction::Lttb, view.span, view.pixels), kept_);
    } else if (kind == Reduction::MinMax) {
      minMax(sample, a, b, bucketWidth(Reduction::MinMax, view.span, view.pixels), kept_);
    } else {
      kept_.clear();
      for (int64_t index = a; index <= b; index++) kept_.push_back(index);
    }
    const size_t n = kept_.size();
    xs_.resize(n);
    ys_.resize(n);
    for (size_t i = 0; i < n; i++) {
      const int64_t index = kept_[i];
      xs_[i] = (static_cast<double>(index) - view.start) / view.span;
      ys_[i] = unitYOf(sample(index), view.min, view.max);
    }
    if (n == 0) return;
    if (kind == Reduction::MinMax) {
      out.insert(out.end(), {kPathMove, static_cast<float>(xs_[0]), static_cast<float>(ys_[0])});
      for (size_t i = 1; i < n; i++) out.insert(out.end(), {kPathLine, static_cast<float>(xs_[i]), static_cast<float>(ys_[i])});
    } else {
      appendRun(out, xs_.data(), ys_.data(), static_cast<int64_t>(n), config_.curve, tangents_);
    }
  };
  int64_t runStart = -1;
  for (int64_t index = from; index <= to; index++) {
    const bool finite = std::isfinite(sample(index));
    if (finite && runStart < 0) runStart = index;
    if (!finite && runStart >= 0) {
      emit(runStart, index - 1);
      runStart = -1;
    }
  }
  if (runStart >= 0) emit(runStart, to);
  return out;
}

const std::vector<float>& Session::buildLive(int32_t series, double headX, double pixels) {
  static const std::vector<float> empty;
  if (series < 0 || series >= seriesCount()) return empty;
  std::vector<float>& out = paths_[static_cast<size_t>(series)];
  out.clear();
  const SampleBuffer& buffer = series_[static_cast<size_t>(series)];
  const LiveFrame& frame = live_.frame();
  const int64_t last = live_.lastVisible(series);
  const double head = live_.head(series);
  if (buffer.size() == 0 || last < 0 || !std::isfinite(head) || !(headX > 0)) return out;
  // From one sample left of the window's edge to the newest one at or before the head's time.
  const int64_t from = std::min(last, std::max(buffer.first(), buffer.firstAtOrAfter(frame.now - frame.window) - 1));
  auto sample = [&](int64_t index) { return live_.shown(series, index, buffer.unchecked(index)); };
  const Reduction kind = chooseReduction(config_.reduction, last - from + 1, pixels * headX);
  const double span = static_cast<double>(last - from + 1);
  const double headY = live_.revealY(headX, unitYOf(head, frame.min, frame.max));
  auto emit = [&](int64_t a, int64_t b, bool withHead) {
    if (kind == Reduction::Lttb) {
      lttb(sample, a, b, bucketWidth(Reduction::Lttb, span, pixels * headX), kept_);
    } else if (kind == Reduction::MinMax) {
      minMax(sample, a, b, bucketWidth(Reduction::MinMax, span, pixels * headX), kept_);
    } else {
      kept_.clear();
      for (int64_t index = a; index <= b; index++) kept_.push_back(index);
    }
    const size_t n = kept_.size() + (withHead ? 1 : 0);
    xs_.resize(n);
    ys_.resize(n);
    for (size_t i = 0; i < kept_.size(); i++) {
      const int64_t index = kept_[i];
      // Never right of the head: a sample stamped at the head's time sits on it.
      xs_[i] = std::min(live_.unitX(buffer.time(index), headX), headX);
      ys_[i] = live_.revealY(xs_[i], unitYOf(sample(index), frame.min, frame.max));
    }
    if (withHead) {
      // The head is the run's last vertex, exactly the point the host draws the dot at.
      xs_[n - 1] = headX;
      ys_[n - 1] = headY;
    }
    if (n == 0) return;
    if (kind == Reduction::MinMax) {
      out.insert(out.end(), {kPathMove, static_cast<float>(xs_[0]), static_cast<float>(ys_[0])});
      for (size_t i = 1; i < n; i++) out.insert(out.end(), {kPathLine, static_cast<float>(xs_[i]), static_cast<float>(ys_[i])});
    } else {
      appendRun(out, xs_.data(), ys_.data(), static_cast<int64_t>(n), config_.curve, tangents_);
    }
  };
  int64_t runStart = -1;
  for (int64_t index = from; index <= last; index++) {
    const bool finite = std::isfinite(buffer.unchecked(index));
    if (finite && runStart < 0) runStart = index;
    if (!finite && runStart >= 0) {
      emit(runStart, index - 1, false);
      runStart = -1;
    }
  }
  // `last` is finite (see `LiveLine::stepHeads`), so the final run ends at it and takes the head.
  if (runStart >= 0) emit(runStart, last, true);
  return out;
}

const std::vector<float>& Session::lastPath(int32_t series) const {
  static const std::vector<float> empty;
  if (series < 0 || series >= seriesCount()) return empty;
  return paths_[static_cast<size_t>(series)];
}

int64_t Session::nearest(const View& view, double unitX) const {
  const int64_t last = lastIndex();
  if (last < 0 || !std::isfinite(unitX) || !(view.span > 0)) return -1;
  // Ties go left, like `nearestIndex`.
  const double exact = view.start + unitX * view.span;
  const auto index = static_cast<int64_t>(std::ceil(exact - 0.5));
  return std::clamp(index, firstIndex(), last);
}

int32_t Session::bins(int32_t series, int64_t from, int64_t to, int32_t count, std::vector<double>& summaries,
                      std::vector<int64_t>& indexes) const {
  summaries.clear();
  indexes.clear();
  if (series < 0 || series >= seriesCount() || count <= 0) return 0;
  const SampleBuffer& buffer = series_[static_cast<size_t>(series)];
  const int64_t low = std::max(from, buffer.first());
  const int64_t high = std::min(to, buffer.total() - 1);
  if (high < low) return 0;
  const int64_t n = high - low + 1;
  const int64_t bins = std::min<int64_t>(count, n);
  for (int64_t bin = 0; bin < bins; bin++) {
    const int64_t a = low + bin * n / bins;
    const int64_t b = low + (bin + 1) * n / bins - 1;
    double min = std::numeric_limits<double>::infinity();
    double max = -std::numeric_limits<double>::infinity();
    double sum = 0;
    int64_t finite = 0;
    int64_t best = a;
    for (int64_t index = a; index <= b; index++) {
      const double value = buffer.unchecked(index);
      if (!std::isfinite(value)) continue;
      if (value > max) best = index;
      min = std::min(min, value);
      max = std::max(max, value);
      sum += value;
      finite++;
    }
    summaries.push_back(finite ? min : kNaN);
    summaries.push_back(finite ? max : kNaN);
    summaries.push_back(finite ? sum / static_cast<double>(finite) : kNaN);
    indexes.push_back(best);
  }
  return static_cast<int32_t>(bins);
}

}  // namespace kitchart
