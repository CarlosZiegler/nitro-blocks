#include "ChartMath.hpp"

#include <cstdio>
#include <cstdlib>
#include <limits>

namespace kitchart {

namespace {

int sign(double value) { return value < 0 ? -1 : value > 0 ? 1 : 0; }
}  // namespace

double clean(double value) {
  if (!std::isfinite(value)) return value;
  char buffer[40];
  std::snprintf(buffer, sizeof buffer, "%.12g", value);
  return std::strtod(buffer, nullptr);
}

double tickStep(double min, double max, double count) {
  const double span = max - min;
  if (!(span > 0) || !(count > 0) || !std::isfinite(span)) return 0;
  const double raw = span / count;
  const double power = std::floor(std::log10(raw));
  const double base = std::pow(10.0, power);
  const double error = raw / base;
  const double factor = error >= std::sqrt(50.0) ? 10 : error >= std::sqrt(10.0) ? 5 : error >= std::sqrt(2.0) ? 2 : 1;
  return clean(factor * base);
}

std::vector<double> ticks(double min, double max, double count) {
  std::vector<double> values;
  if (!std::isfinite(min) || !std::isfinite(max)) return values;
  if (min == max) {
    values.push_back(min);
    return values;
  }
  const double low = std::min(min, max);
  const double high = std::max(min, max);
  const double step = tickStep(low, high, count);
  if (!(step > 0)) return values;
  const double first = std::ceil(clean(low / step));
  const double last = std::floor(clean(high / step));
  const double total = std::min(last - first + 1, static_cast<double>(kMaxTicks));
  if (!(total > 0)) return values;
  const double start = first * step;
  for (int32_t index = 0; index < static_cast<int32_t>(total); index++) {
    const double value = clean(start + index * step);
    if (value < low || value > high) continue;
    if (!values.empty() && value <= values.back()) continue;
    values.push_back(value);
  }
  return values;
}

Domain niceDomain(double min, double max, double count) {
  double low = min;
  double high = max;
  double previous = 0;
  for (int attempt = 0; attempt < 10; attempt++) {
    const double step = tickStep(low, high, count);
    if (step == 0 || step == previous) break;
    low = clean(std::floor(clean(low / step)) * step);
    high = clean(std::ceil(clean(high / step)) * step);
    previous = step;
  }
  return {low, high};
}

Domain valueDomain(const double* values, int64_t count, const DomainOptions& options) {
  double low = std::numeric_limits<double>::infinity();
  double high = -std::numeric_limits<double>::infinity();
  for (int64_t index = 0; index < count; index++) {
    const double value = values[index];
    if (!std::isfinite(value)) continue;
    if (value < low) low = value;
    if (value > high) high = value;
  }
  if (low > high) {
    low = 0;
    high = 1;
  }
  if (options.includeZero) {
    low = std::min(low, 0.0);
    high = std::max(high, 0.0);
  }
  if (low == high) {
    const double pad = low == 0 ? 1 : std::fabs(low) * 0.1;
    if (options.includeZero && low >= 0) {
      high = low == 0 ? 1 : low + pad;
    } else if (options.includeZero) {
      low -= pad;
    } else {
      low -= pad;
      high += pad;
    }
  }
  const bool hasMin = std::isfinite(options.fixedMin);
  const bool hasMax = std::isfinite(options.fixedMax);
  if (hasMin) low = options.fixedMin;
  if (hasMax) high = options.fixedMax;
  if (!(high > low)) {
    if (hasMax && !hasMin) {
      low = high - 1;
    } else {
      high = low + 1;
    }
  }
  Domain domain{low, high};
  if (options.nice && !(hasMin && hasMax)) domain = niceDomain(low, high, options.tickCount);
  double min = hasMin ? options.fixedMin : domain.min;
  double max = hasMax ? options.fixedMax : domain.max;
  if (!std::isfinite(min) || !std::isfinite(max) || !(max > min)) {
    min = std::isfinite(low) ? low : 0;
    max = std::isfinite(high) && high > min ? high : min + 1;
  }
  return {min, max};
}

namespace {
/// low…high with headroom, rounded out to a tick step; finite and increasing for finite input.
Domain paddedDomain(double low, double high, double headroom, double tickCount) {
  const double width = high - low;
  double pad = 0;
  if (std::isfinite(width)) {
    double span = width;
    if (span == 0) span = std::fabs(high) * 0.1;
    if (span == 0) span = 1;
    pad = span * headroom;
  } else {
    // Half the span when the full one overflows (as for -1e308…1e308).
    pad = (high / 2 - low / 2) * 2 * headroom;
  }
  const double paddedMin = low - pad;
  const double paddedMax = high + pad;
  double step = tickStep(paddedMin, paddedMax, tickCount);
  if (step == 0) step = 1;
  const double min = clean(std::floor(paddedMin / step) * step);
  const double max = clean(std::ceil(paddedMax / step) * step);
  if (std::isfinite(min) && std::isfinite(max) && max > min) return {min, max};
  if (low < high) return {low, high};
  double room = std::fabs(low) * 0.1;
  if (room == 0) room = 1;
  return std::isfinite(high + room) ? Domain{low, high + room} : Domain{low - room, high};
}
}  // namespace

Domain liveDomain(const Domain* previous, double low, double high, double headroom, double shrinkBelow,
                  double tickCount) {
  if (!(low <= high)) return previous ? *previous : Domain{0, 1};
  const Domain target = paddedDomain(low, high, headroom, tickCount);
  if (!previous) return target;
  const bool fits = low >= previous->min && high <= previous->max;
  // Halves keep the width finite for data near the limits of a double.
  double width = previous->max / 2 - previous->min / 2;
  if (width == 0) width = 1;
  const double used = (high / 2 - low / 2) / width;
  if (fits && used >= shrinkBelow) return *previous;
  return target;
}

void monotoneTangents(const double* xs, const double* ys, int64_t n, std::vector<double>& tangents) {
  tangents.assign(static_cast<size_t>(std::max<int64_t>(n, 0)), 0.0);
  if (n < 2) return;
  auto secant = [&](int64_t i) {
    const double width = xs[i + 1] - xs[i];
    return width == 0 ? 0.0 : (ys[i + 1] - ys[i]) / width;
  };
  for (int64_t i = 1; i < n - 1; i++) {
    const double before = secant(i - 1);
    const double after = secant(i);
    const double h0 = xs[i] - xs[i - 1];
    const double h1 = xs[i + 1] - xs[i];
    if (before * after <= 0 || h0 + h1 == 0) continue;
    const double parabola = (before * h1 + after * h0) / (h0 + h1);
    tangents[i] = (sign(before) + sign(after)) *
                  std::min(std::min(std::fabs(before), std::fabs(after)), 0.5 * std::fabs(parabola));
  }
  auto end = [](double secantValue, double neighbour) {
    const double one = (3 * secantValue - neighbour) / 2;
    if (sign(one) != sign(secantValue)) return 0.0;
    return std::fabs(one) > 3 * std::fabs(secantValue) ? 3 * secantValue : one;
  };
  tangents[0] = n == 2 ? secant(0) : end(secant(0), tangents[1]);
  tangents[n - 1] = n == 2 ? secant(0) : end(secant(n - 2), tangents[n - 2]);
}

namespace {
void cubicLine(std::vector<float>& out, double fx, double fy, double tx, double ty) {
  const double dx = (tx - fx) / 3;
  const double dy = (ty - fy) / 3;
  out.insert(out.end(), {kPathCubic, static_cast<float>(fx + dx), static_cast<float>(fy + dy),
                         static_cast<float>(tx - dx), static_cast<float>(ty - dy), static_cast<float>(tx),
                         static_cast<float>(ty)});
}
}  // namespace

void appendRun(std::vector<float>& out, const double* xs, const double* ys, int64_t count, Curve curve,
               std::vector<double>& scratch) {
  if (count <= 0) return;
  out.insert(out.end(), {kPathMove, static_cast<float>(xs[0]), static_cast<float>(ys[0])});
  if (curve == Curve::Linear) {
    for (int64_t i = 1; i < count; i++) cubicLine(out, xs[i - 1], ys[i - 1], xs[i], ys[i]);
    return;
  }
  if (curve == Curve::Step) {
    for (int64_t i = 1; i < count; i++) {
      const double middle = (xs[i - 1] + xs[i]) / 2;
      cubicLine(out, xs[i - 1], ys[i - 1], middle, ys[i - 1]);
      cubicLine(out, middle, ys[i - 1], middle, ys[i]);
      cubicLine(out, middle, ys[i], xs[i], ys[i]);
    }
    return;
  }
  monotoneTangents(xs, ys, count, scratch);
  for (int64_t i = 1; i < count; i++) {
    const double third = (xs[i] - xs[i - 1]) / 3;
    out.insert(out.end(), {kPathCubic, static_cast<float>(xs[i - 1] + third),
                           static_cast<float>(ys[i - 1] + scratch[i - 1] * third), static_cast<float>(xs[i] - third),
                           static_cast<float>(ys[i] - scratch[i] * third), static_cast<float>(xs[i]),
                           static_cast<float>(ys[i])});
  }
}

void stackValues(const double* series, int32_t seriesCount, int64_t count, std::vector<double>& lower,
                 std::vector<double>& upper, double& min, double& max) {
  std::vector<double> above(static_cast<size_t>(count), 0.0);
  std::vector<double> below(static_cast<size_t>(count), 0.0);
  lower.assign(static_cast<size_t>(seriesCount * count), 0.0);
  upper.assign(static_cast<size_t>(seriesCount * count), 0.0);
  min = 0;
  max = 0;
  for (int32_t s = 0; s < seriesCount; s++) {
    for (int64_t index = 0; index < count; index++) {
      const double raw = series[s * count + index];
      const double value = std::isfinite(raw) ? raw : 0;
      const size_t at = static_cast<size_t>(s * count + index);
      if (value >= 0) {
        lower[at] = above[index];
        above[index] += value;
        upper[at] = above[index];
      } else {
        upper[at] = below[index];
        below[index] += value;
        lower[at] = below[index];
      }
      min = std::min(min, below[index]);
      max = std::max(max, above[index]);
    }
  }
}

Reduction chooseReduction(Reduction reduction, int64_t samples, double pixels) {
  if (reduction != Reduction::Auto) return reduction;
  return static_cast<double>(samples) <= std::max(pixels, 2.0) ? Reduction::None : Reduction::Lttb;
}

double bucketWidth(Reduction reduction, double span, double pixels) {
  const double buckets = reduction == Reduction::Lttb ? std::max(std::floor(pixels / 2), 16.0)
                                                      : std::max(std::floor(pixels), 16.0);
  return std::max(span / buckets, 1.0);
}

}  // namespace kitchart
