// SPDX-License-Identifier: BSD-3-Clause
// Host-only alignment of multiple feeds onto a common bar index (MVP).

#pragma once

#include <OTL/otl_host_io.h>

#include <cstddef>
#include <string>
#include <vector>

namespace otl {

/// Future: union timestamps, forward-fill gaps. MVP uses inner index join only.
enum class AlignmentPolicy {
    kInnerJoinIndex,  ///< min(N_a, N_b) steps; primary series drives `TickSample` rows
};

/// Result of aligning one primary series to a common step count (MVP: copy primary only).
struct AlignedFrame {
    AlignmentPolicy policy = AlignmentPolicy::kInnerJoinIndex;
    size_t steps             = 0;
    std::vector<TickSample> primary_ticks;
};

/// Joins two `IMarketSeriesSource` on **bar index** (not wall-clock merge yet).
/// Writes `min(a.tick_count(), b.tick_count())` rows from **primary** into `out`.
/// Fails if either series is empty or lengths differ and `require_equal_length` is true.
bool alignment_inner_join_index(const IMarketSeriesSource& primary,
                                const IMarketSeriesSource& secondary,
                                AlignedFrame& out, bool require_equal_length,
                                std::string* err_msg = nullptr);

}  // namespace otl
