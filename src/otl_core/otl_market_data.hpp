// SPDX-License-Identifier: BSD-3-Clause
// One CSV row exposed to OTLMarketRenderer / getattribute (stream vector3).
// Full per-tick feed state (including dt, spread, MA) lives in <OTL/otl_host_io.h> (TickSample).

#pragma once

namespace otl {

/// Current market row: maps to OSL vector3.
/// Legacy corn CSV: (close, volume, open_interest).
/// Market Lab 3-column CSV: set `unix_ts` nonzero → vector3 is (unix_ts, close, volume).
struct MarketDataRow {
    float unix_ts       = 0.f;
    float close         = 0.f;
    float volume        = 0.f;
    float open_interest = 0.f;
};

}  // namespace otl
