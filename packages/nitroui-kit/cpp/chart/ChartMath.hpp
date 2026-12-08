// Chart math shared by the iOS and Android chart hosts. Every function mirrors one in
// `src/charts` (the TypeScript reference); the golden tests in `test/chart-core.test.ts` run both
// on the same inputs.
#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

namespace kitchart {

struct Domain {
  double min = 0;
  double max = 1;
};

// Path data commands, in the unit square (see `src/charts/curve.ts` and `reduce.ts`).
constexpr float kPathMove = 0;
constexpr float kPathCubic = 1;
constexpr float kPathLine = 2;

enum class Curve : int32_t { Monotone = 0, Linear = 1, Step = 2 };
enum class Reduction : int32_t { Auto = 0, Lttb = 1, MinMax = 2, None = 3 };

/// `Number(value.toPrecision(12))`.
double clean(double value);

/// A step of 1, 2 or 5 times a power of ten splitting min…max into about `count` intervals.
double tickStep(double min, double max, double count);

/// No axis needs more ticks than this.
constexpr int32_t kMaxTicks = 1000;

/// Every multiple of the tick step inside min…max, inclusive.
std::vector<double> ticks(double min, double max, double count);

/// A domain widened outward to whole tick steps.
Domain niceDomain(double min, double max, double count);

struct DomainOptions {
  double fixedMin = __builtin_nan("");
  double fixedMax = __builtin_nan("");
  bool includeZero = false;
  bool nice = true;
  double tickCount = 4;
};

/// The value domain for the finite values among `values` (`valueAxis` without ticks).
Domain valueDomain(const double* values, int64_t count, const DomainOptions& options);

/// The live domain: grows at once with headroom, shrinks only when the data uses less than half.
Domain liveDomain(const Domain* previous, double low, double high, double headroom = 0.1,
                  double shrinkBelow = 0.5, double tickCount = 4);

/// Steffen monotone tangents for points in x order.
void monotoneTangents(const double* xs, const double* ys, int64_t count, std::vector<double>& out);

/// Path data of one run of finite points, appended to `out`.
void appendRun(std::vector<float>& out, const double* xs, const double* ys, int64_t count, Curve curve,
               std::vector<double>& scratch);

/// Positive values pile up from zero and negative values pile down, series by series.
/// `series[s * count + index]`; missing values count as zero. Fills lower and upper the same way.
void stackValues(const double* series, int32_t seriesCount, int64_t count, std::vector<double>& lower,
                 std::vector<double>& upper, double& min, double& max);

/// The reducer `auto` picks for `samples` over `pixels`.
Reduction chooseReduction(Reduction reduction, int64_t samples, double pixels);

/// Bucket width in samples: two pixels per LTTB point, one per min/max pair.
double bucketWidth(Reduction reduction, double span, double pixels);

inline int64_t bucketOf(int64_t index, double width) { return static_cast<int64_t>(std::floor(index / width)); }

/// Largest-Triangle-Three-Buckets over from…to with buckets anchored at index 0, so a window that
/// scrolls by whole samples keeps its buckets. `value(i)` reads sample `i`. Kept indexes in order.
template <typename Value>
void lttb(const Value& value, int64_t from, int64_t to, double width, std::vector<int64_t>& kept) {
  kept.clear();
  if (to < from) return;
  if (to - from < 2 || !(width > 1)) {
    for (int64_t index = from; index <= to; index++) kept.push_back(index);
    return;
  }
  kept.push_back(from);
  int64_t previous = from;
  // Start with the bucket that holds `from`: the samples after it in that bucket are candidates too.
  int64_t bucket = bucketOf(from, width);
  const int64_t lastBucket = bucketOf(to, width);
  while (bucket <= lastBucket) {
    const int64_t start = std::max(from + 1, static_cast<int64_t>(std::ceil(bucket * width)));
    const int64_t end = std::min(to - 1, static_cast<int64_t>(std::ceil((bucket + 1) * width)) - 1);
    bucket++;
    if (start > end) continue;
    // The average of the next bucket; the last sample is a bucket of its own.
    const int64_t nextStart = end + 1;
    const int64_t nextEnd = std::min(to - 1, static_cast<int64_t>(std::ceil((bucket + 1) * width)) - 1);
    double averageX = 0;
    double averageY = 0;
    int64_t n = 0;
    for (int64_t index = nextStart; index <= nextEnd; index++) {
      averageX += static_cast<double>(index);
      averageY += value(index);
      n++;
    }
    if (n == 0) {
      averageX = static_cast<double>(to);
      averageY = value(to);
    } else {
      averageX /= static_cast<double>(n);
      averageY /= static_cast<double>(n);
    }
    const double ax = static_cast<double>(previous);
    const double ay = value(previous);
    int64_t best = start;
    double bestArea = -1;
    for (int64_t index = start; index <= end; index++) {
      const double area =
          std::fabs((ax - averageX) * (value(index) - ay) - (ax - static_cast<double>(index)) * (averageY - ay));
      if (area > bestArea) {
        bestArea = area;
        best = index;
      }
    }
    kept.push_back(best);
    previous = best;
  }
  if (kept.back() != to) kept.push_back(to);
}

/// The lowest and highest sample of each anchored bucket, in index order, plus the run's ends.
template <typename Value>
void minMax(const Value& value, int64_t from, int64_t to, double width, std::vector<int64_t>& kept) {
  kept.clear();
  if (to < from) return;
  if (!(width > 1)) {
    for (int64_t index = from; index <= to; index++) kept.push_back(index);
    return;
  }
  kept.push_back(from);
  int64_t index = from;
  while (index <= to) {
    const int64_t bucket = bucketOf(index, width);
    const int64_t end = std::min(to, static_cast<int64_t>(std::ceil((bucket + 1) * width)) - 1);
    int64_t low = index;
    int64_t high = index;
    for (int64_t at = index; at <= end; at++) {
      const double sample = value(at);
      if (sample < value(low)) low = at;
      if (sample > value(high)) high = at;
    }
    const int64_t first = std::min(low, high);
    const int64_t second = std::max(low, high);
    if (first != kept.back()) kept.push_back(first);
    if (second != first) kept.push_back(second);
    index = std::max(end + 1, index + 1);
  }
  if (kept.back() != to) kept.push_back(to);
}

}  // namespace kitchart
