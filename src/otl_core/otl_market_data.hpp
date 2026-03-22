// SPDX-License-Identifier: BSD-3-Clause
// One CSV row exposed to OTLMarketRenderer / getattribute (stream vector3).

#pragma once

namespace otl {

/// Current market row: maps to OSL vector3 as (close, volume, open_interest).
/// "close" is the tick / last price column; "open_interest" is the futures OI field.
struct MarketDataRow {
    float close         = 0.f;
    float volume        = 0.f;
    float open_interest = 0.f;
};

}  // namespace otl
