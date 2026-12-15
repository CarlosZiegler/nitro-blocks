// Golden-test driver for the chart core. Reads one command per line from stdin and prints one line
// of numbers per command, so `test/chart-core.test.ts` can compare every result with the TypeScript
// reference on the same inputs. NaN prints as `nan`.
#include <cmath>
#include <cstdio>
#include <iostream>
#include <sstream>
#include <string>
#include <thread>
#include <vector>

#include "../../cpp/chart/ChartLive.hpp"
#include "../../cpp/chart/ChartMath.hpp"
#include "../../cpp/chart/ChartSession.hpp"
#include "../../cpp/include/KitChartCore.h"

using namespace kitchart;

namespace {

std::istringstream* input = nullptr;

double number() {
  std::string token;
  *input >> token;
  return std::strtod(token.c_str(), nullptr);
}

int64_t integer() { return static_cast<int64_t>(number()); }

std::vector<double> numbers(int64_t count) {
  std::vector<double> values(static_cast<size_t>(count));
  for (auto& value : values) value = number();
  return values;
}

void print(double value) {
  if (std::isnan(value)) {
    std::printf(" nan");
  } else {
    std::printf(" %.17g", value);
  }
}

template <typename List>
void printAll(const List& values) {
  for (auto value : values) print(static_cast<double>(value));
}

}  // namespace

int main() {
  std::string line;
  while (std::getline(std::cin, line)) {
    if (line.empty()) continue;
    std::istringstream stream(line);
    input = &stream;
    std::string command;
    stream >> command;
    std::printf("%s", command.c_str());
    if (command == "tickStep") {
      const double min = number(), max = number(), count = number();
      print(tickStep(min, max, count));
    } else if (command == "ticks") {
      const double min = number(), max = number(), count = number();
      printAll(ticks(min, max, count));
    } else if (command == "nice") {
      const double min = number(), max = number(), count = number();
      const Domain domain = niceDomain(min, max, count);
      print(domain.min);
      print(domain.max);
    } else if (command == "domain") {
      DomainOptions options;
      options.includeZero = number() != 0;
      options.nice = number() != 0;
      options.tickCount = number();
      options.fixedMin = number();
      options.fixedMax = number();
      const auto values = numbers(integer());
      const Domain domain = valueDomain(values.data(), static_cast<int64_t>(values.size()), options);
      print(domain.min);
      print(domain.max);
    } else if (command == "monotone") {
      const int64_t n = integer();
      const auto xs = numbers(n);
      const auto ys = numbers(n);
      std::vector<double> tangents;
      monotoneTangents(xs.data(), ys.data(), n, tangents);
      printAll(tangents);
    } else if (command == "curve") {
      const auto curve = static_cast<Curve>(integer());
      const int64_t n = integer();
      const auto xs = numbers(n);
      const auto ys = numbers(n);
      std::vector<float> out;
      std::vector<double> scratch;
      appendRun(out, xs.data(), ys.data(), n, curve, scratch);
      printAll(out);
    } else if (command == "stack") {
      const auto seriesCount = static_cast<int32_t>(integer());
      const int64_t count = integer();
      const auto values = numbers(seriesCount * count);
      std::vector<double> lower, upper;
      double min = 0, max = 0;
      stackValues(values.data(), seriesCount, count, lower, upper, min, max);
      printAll(lower);
      printAll(upper);
      print(min);
      print(max);
    } else if (command == "lttb" || command == "minmax") {
      const double width = number();
      const int64_t from = integer(), to = integer();
      const auto values = numbers(integer());
      auto sample = [&values](int64_t index) { return values[static_cast<size_t>(index)]; };
      std::vector<int64_t> kept;
      if (command == "lttb") {
        lttb(sample, from, to, width, kept);
      } else {
        minMax(sample, from, to, width, kept);
      }
      printAll(kept);
    } else if (command == "sample") {
      // capacity curve reduction start span min max pixels n values…: appended, then one build.
      KCConfig config{1, integer(), static_cast<int32_t>(integer()), static_cast<int32_t>(integer()), 0, 0, 1, 4, NAN, NAN};
      KCView view{number(), number(), number(), number(), number()};
      const auto values = numbers(integer());
      KCChart* chart = kc_chart_create();
      kc_chart_configure(chart, &config);
      kc_chart_append(chart, 0, values.data(), static_cast<int64_t>(values.size()));
      int32_t length = 0;
      const float* path = kc_chart_build(chart, 0, &view, &length);
      for (int32_t index = 0; index < length; index++) print(path[index]);
      kc_chart_destroy(chart);
    } else if (command == "session") {
      // live capacity includeZero n values…: appended one at a time; prints domain, ticks, first, last.
      KCConfig config{1, 0, 0, 0, 0, 0, 1, 4, NAN, NAN};
      config.live = static_cast<int32_t>(integer());
      config.capacity = integer();
      config.includeZero = static_cast<int32_t>(integer());
      const auto values = numbers(integer());
      KCChart* chart = kc_chart_create();
      kc_chart_configure(chart, &config);
      if (config.live) {
        for (const double value : values) kc_chart_append(chart, 0, &value, 1);
      } else {
        kc_chart_replace(chart, 0, values.data(), static_cast<int64_t>(values.size()));
      }
      double min = 0, max = 0;
      kc_chart_domain(chart, &min, &max);
      print(min);
      print(max);
      double tickValues[64];
      const int32_t count = kc_chart_ticks(chart, tickValues, 64);
      print(count);
      for (int32_t index = 0; index < std::min(count, 64); index++) print(tickValues[index]);
      print(static_cast<double>(kc_chart_first_index(chart)));
      print(static_cast<double>(kc_chart_last_index(chart)));
      kc_chart_destroy(chart);
    } else if (command == "storefeed") {
      // capacity n values…: a store that only had its capacity set, fed one sample at a time.
      const int64_t capacity = integer();
      const auto values = numbers(integer());
      KCChart* chart = kc_chart_create();
      kc_chart_set_capacity(chart, capacity);
      for (const double value : values) kc_chart_append(chart, 0, &value, 1);
      print(static_cast<double>(kc_chart_first_index(chart)));
      print(static_cast<double>(kc_chart_last_index(chart)));
      double min = 0, max = 0;
      kc_chart_domain(chart, &min, &max);
      print(min);
      print(max);
      kc_chart_destroy(chart);
    } else if (command == "threads") {
      // Calls from the creating thread count nothing; a call from another thread counts once.
      KCChart* chart = kc_chart_create();
      const int64_t before = kc_chart_cross_thread_calls();
      kc_chart_revision(chart);
      print(static_cast<double>(kc_chart_cross_thread_calls() - before));
      std::thread([chart] { kc_chart_revision(chart); }).join();
      print(static_cast<double>(kc_chart_cross_thread_calls() - before));
      kc_chart_destroy(chart);
    } else if (command == "nearest") {
      KCView view{number(), number(), 0, 1, 300};
      const double unitX = number();
      const auto values = numbers(integer());
      KCChart* chart = kc_chart_create();
      kc_chart_replace(chart, 0, values.data(), static_cast<int64_t>(values.size()));
      print(static_cast<double>(kc_chart_nearest(chart, &view, unitX)));
      kc_chart_destroy(chart);
    } else if (command == "bins") {
      const int64_t from = integer(), to = integer();
      const auto count = static_cast<int32_t>(integer());
      const auto values = numbers(integer());
      KCChart* chart = kc_chart_create();
      kc_chart_replace(chart, 0, values.data(), static_cast<int64_t>(values.size()));
      std::vector<double> summaries(static_cast<size_t>(count) * 3);
      std::vector<int64_t> indexes(static_cast<size_t>(count));
      const int32_t bins = kc_chart_bins(chart, 0, from, to, count, summaries.data(), indexes.data());
      print(bins);
      for (int32_t index = 0; index < bins * 3; index++) print(summaries[static_cast<size_t>(index)]);
      for (int32_t index = 0; index < bins; index++) print(static_cast<double>(indexes[static_cast<size_t>(index)]));
      kc_chart_destroy(chart);
    } else if (command == "live") {
      // curve window smoothing exaggerate snap paused headX n [kind time value]…: kind 0 appends a
      // sample at its time, 1 steps the clock to `time`, 2 appends a sample stamped on arrival.
      // After every step it builds the line and checks the head against the path's end. Prints the
      // steps, the steps with a head, the largest distance between the returned head and the last
      // vertex, whether any coordinate was not finite, and the last head value, min and max.
      KCConfig config{1, 4096, static_cast<int32_t>(integer()), 0, 1, 0, 1, 4, NAN, NAN};
      KCLiveConfig live{number(), number(), static_cast<int32_t>(integer()), static_cast<int32_t>(integer()),
                        static_cast<int32_t>(integer()), 0, 1, 0, 0};
      const double headX = number();
      const int64_t events = integer();
      KCChart* chart = kc_chart_create();
      kc_chart_configure(chart, &config);
      kc_chart_live_configure(chart, &live);
      int64_t steps = 0, withHead = 0;
      double distance = 0;
      int nonFinite = 0;
      KCLiveFrame frame{};
      for (int64_t event = 0; event < events; event++) {
        const auto kind = integer();
        const double time = number(), value = number();
        if (kind == 0) {
          kc_chart_append_at(chart, 0, &time, &value, 1);
        } else if (kind == 2) {
          kc_chart_append(chart, 0, &value, 1);
        } else {
          kc_chart_live_step(chart, time, &frame);
          steps++;
          int32_t length = 0;
          float head[2];
          const float* path = kc_chart_build_live(chart, 0, headX, 1179, &length, head);
          for (int32_t index = 0; index < length; index++) {
            if (!std::isfinite(path[index])) nonFinite = 1;
          }
          if (length >= 3 && std::isfinite(head[0])) {
            withHead++;
            distance = std::max(distance, static_cast<double>(std::hypot(path[length - 2] - head[0], path[length - 1] - head[1])));
            if (head[0] != static_cast<float>(headX)) distance = std::max(distance, 1.0);
          }
        }
      }
      print(static_cast<double>(steps));
      print(static_cast<double>(withHead));
      print(distance);
      print(nonFinite);
      print(kc_chart_live_head(chart, 0));
      print(frame.min);
      print(frame.max);
      kc_chart_destroy(chart);
    } else if (command == "live-transitions") {
      KCConfig config{2, 64, 0, 0, 1, 0, 1, 4, NAN, NAN};
      KCLiveConfig live{10, 0.08, 0, 0, 1, 0, 1, 1, 0};
      KCLiveFrame frame{};
      KCChart* chart = kc_chart_create();
      kc_chart_configure(chart, &config);
      kc_chart_live_configure(chart, &live);
      kc_chart_live_step(chart, 100, &frame);
      const double stamp = 100, large = 500, small = 2;
      kc_chart_append_at(chart, 0, &stamp, &large, 1);
      kc_chart_append_at(chart, 1, &stamp, &small, 1);
      kc_chart_live_step(chart, 100, &frame);
      print(frame.dataOpacity);
      kc_chart_live_step(chart, 100.1, &frame);
      print(frame.dataOpacity);
      float head[2];
      int32_t length;
      const float* path = kc_chart_build_live(chart, 1, 0.9, 900, &length, head);
      print(path[length - 1] - head[1]);
      kc_chart_live_step(chart, 101, &frame);
      print(frame.dataOpacity);
      print(frame.settling);

      live.window = 30;
      live.hiddenSeries = 1;
      kc_chart_live_configure(chart, &live);
      kc_chart_live_step(chart, 105, &frame);
      print(frame.window);
      kc_chart_live_step(chart, 105.375, &frame);
      print(frame.window);
      print(frame.targetMax);
      kc_chart_live_step(chart, 105.75, &frame);
      print(frame.now);
      print(frame.window);

      live.paused = 0;
      kc_chart_live_configure(chart, &live);
      kc_chart_live_step(chart, 120, &frame);
      print(frame.now);
      for (int step = 1; step <= 240; step++) kc_chart_live_step(chart, 120 + step / 60.0, &frame);
      print(frame.now);
      kc_chart_destroy(chart);
    } else if (command == "settle") {
      // hz seconds from to smoothing: a head at `from` that gets `to`, stepped at `hz`. Prints the
      // head value at the end and the per-frame ratio of its first three moves.
      const double hz = number(), seconds = number(), from = number(), to = number(), smoothing = number();
      KCConfig config{1, 64, 0, 0, 1, 0, 1, 4, NAN, NAN};
      KCLiveConfig live{30, smoothing, 0, 0, 0, 0, 1, 0, 0};
      KCChart* chart = kc_chart_create();
      kc_chart_configure(chart, &config);
      kc_chart_live_configure(chart, &live);
      const double low = -1000, high = 1000;
      double t = 1000;
      kc_chart_append_at(chart, 0, &t, &low, 1);
      t += 0.001;
      kc_chart_append_at(chart, 0, &t, &high, 1);
      t += 0.001;
      kc_chart_append_at(chart, 0, &t, &from, 1);
      kc_chart_live_step(chart, t, nullptr);
      t += 0.001;
      kc_chart_append_at(chart, 0, &t, &to, 1);
      double moves[4] = {0, 0, 0, 0};
      double previous = kc_chart_live_head(chart, 0);
      const int64_t frames = static_cast<int64_t>(std::llround(seconds * hz));
      for (int64_t frame = 1; frame <= frames; frame++) {
        kc_chart_live_step(chart, t + static_cast<double>(frame) / hz, nullptr);
        const double head = kc_chart_live_head(chart, 0);
        if (frame <= 4) moves[frame - 1] = head - previous;
        previous = head;
      }
      print(previous);
      for (int index = 1; index < 4; index++) print(moves[index - 1] != 0 ? moves[index] / moves[index - 1] : 0);
      kc_chart_destroy(chart);
    } else if (command == "momentum") {
      const auto values = numbers(integer());
      print(detectMomentum(values.data(), static_cast<int64_t>(values.size())));
    } else if (command == "pulse") {
      print(pulseProgress(number()));
    } else if (command == "factor") {
      const double rate = number(), dt = number();
      print(frameFactor(rate, dt));
    } else if (command == "pathy") {
      // curve n xs… ys… x: the y the drawn curve has at x.
      const auto curve = static_cast<Curve>(integer());
      const int64_t n = integer();
      const auto xs = numbers(n);
      const auto ys = numbers(n);
      const double x = number();
      std::vector<float> out;
      std::vector<double> scratch;
      appendRun(out, xs.data(), ys.data(), n, curve, scratch);
      print(pathYAt(out, x));
    } else {
      std::printf(" unknown");
    }
    std::printf("\n");
  }
  return 0;
}
