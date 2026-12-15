#include "include/KitChartStore/HybridChartSamplesStore.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>

#include "../include/KitChartCore.h"

namespace margelo::nitro::uikit {

HybridChartSamplesStore::HybridChartSamplesStore() : _chart(kc_chart_create()) {}

HybridChartSamplesStore::~HybridChartSamplesStore() {
  // The view may still hold its own reference; the session lives until both let go.
  kc_chart_release(_chart);
}

double HybridChartSamplesStore::getHandle() {
  // An id, not the address: Android tags the top byte of heap pointers, past what a double holds.
  return static_cast<double>(kc_chart_id(_chart));
}

double HybridChartSamplesStore::getCrossThreadCalls() {
  return static_cast<double>(kc_chart_cross_thread_calls());
}

namespace {
const double* doublesOf(const ArrayBuffer& samples, int64_t& count) {
  const size_t size = samples.size();
  count = static_cast<int64_t>(size / sizeof(double));
  const uint8_t* data = samples.data();
  if (data == nullptr || reinterpret_cast<uintptr_t>(data) % alignof(double) != 0) {
    count = 0;
    return nullptr;
  }
  return reinterpret_cast<const double*>(data);
}
}  // namespace

void HybridChartSamplesStore::setCapacity(double capacity) {
  if (std::isfinite(capacity) && capacity >= 0) kc_chart_set_capacity(_chart, static_cast<int64_t>(capacity));
}

void HybridChartSamplesStore::replace(double series, const ArrayBuffer& samples) {
  int64_t count = 0;
  const double* values = doublesOf(samples, count);
  kc_chart_replace(_chart, static_cast<int32_t>(series), values, count);
}

void HybridChartSamplesStore::append(double series, const ArrayBuffer& samples) {
  int64_t count = 0;
  const double* values = doublesOf(samples, count);
  if (values != nullptr) kc_chart_append(_chart, static_cast<int32_t>(series), values, count);
}

void HybridChartSamplesStore::appendAt(double series, const ArrayBuffer& times, const ArrayBuffer& samples) {
  int64_t count = 0;
  int64_t timeCount = 0;
  const double* values = doublesOf(samples, count);
  const double* stamps = doublesOf(times, timeCount);
  if (values != nullptr && stamps != nullptr) {
    kc_chart_append_at(_chart, static_cast<int32_t>(series), stamps, values, std::min(count, timeCount));
  }
}

void HybridChartSamplesStore::setSeriesCount(double count) {
  if (std::isfinite(count)) kc_chart_set_series_count(_chart, static_cast<int32_t>(count));
}

void HybridChartSamplesStore::setSpacing(double seconds) {
  if (std::isfinite(seconds)) kc_chart_set_spacing(_chart, seconds);
}

} // namespace margelo::nitro::uikit
