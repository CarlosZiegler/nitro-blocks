#pragma once

#include <KitControls/HybridChartSamplesStoreSpec.hpp>

struct KCChart;

namespace margelo::nitro::uikit {

/// The samples of one chart, in a core session shared with the chart view (`samplesHandle`).
/// `ArrayBuffer` samples are read in place on the JavaScript thread and copied into the session.
class HybridChartSamplesStore final : public HybridChartSamplesStoreSpec {
public:
  HybridChartSamplesStore();
  ~HybridChartSamplesStore() override;

  double getHandle() override;
  double getCrossThreadCalls() override;
  void setCapacity(double capacity) override;
  void replace(double series, const ArrayBuffer& samples) override;
  void append(double series, const ArrayBuffer& samples) override;
  void appendAt(double series, const ArrayBuffer& times, const ArrayBuffer& samples) override;
  void setSeriesCount(double count) override;
  void setSpacing(double seconds) override;

private:
  KCChart* _chart;
};

} // namespace margelo::nitro::uikit
