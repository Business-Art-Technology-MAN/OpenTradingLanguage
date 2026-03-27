// SPDX-License-Identifier: BSD-3-Clause

#include <OTL/otl_alignment.h>

#include <algorithm>
#include <sstream>

namespace otl {

bool
alignment_inner_join_index(const IMarketSeriesSource& primary,
                           const IMarketSeriesSource& secondary, AlignedFrame& out,
                           bool require_equal_length, std::string* err_msg)
{
    out.primary_ticks.clear();
    out.policy = AlignmentPolicy::kInnerJoinIndex;

    size_t na = primary.tick_count();
    size_t nb = secondary.tick_count();
    if (na == 0 || nb == 0) {
        if (err_msg)
            *err_msg = "empty series";
        return false;
    }
    if (require_equal_length && na != nb) {
        if (err_msg) {
            std::ostringstream o;
            o << "length mismatch: primary=" << na << " secondary=" << nb;
            *err_msg = o.str();
        }
        return false;
    }

    out.steps = std::min(na, nb);
    out.primary_ticks.resize(out.steps);
    for (size_t i = 0; i < out.steps; ++i)
        primary.tick_at(i, out.primary_ticks[i]);
    return true;
}

}  // namespace otl
