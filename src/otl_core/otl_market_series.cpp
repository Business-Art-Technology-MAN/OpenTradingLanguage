// SPDX-License-Identifier: BSD-3-Clause
// OTL_Core — CSV ingestion for InMemoryMarketSeriesSource (host I/O; no trading logic).

#include <OTL/otl_host_io.h>

#include <OpenImageIO/filesystem.h>
#include <OpenImageIO/strutil.h>

#include <string>
#include <vector>

namespace {

void
split_csv_tokens(const std::string& line, std::vector<std::string>& tokens)
{
    tokens.clear();
    size_t start = 0;
    while (start <= line.size()) {
        size_t comma = line.find(',', start);
        std::string tok = (comma == std::string::npos)
                              ? line.substr(start)
                              : line.substr(start, comma - start);
        tok = OIIO::Strutil::strip(tok);
        if (tok.size() >= 2 && tok.front() == '"' && tok.back() == '"')
            tok = tok.substr(1, tok.size() - 2);
        tokens.push_back(tok);
        if (comma == std::string::npos)
            break;
        start = comma + 1;
    }
}

}  // namespace

namespace otl {

void
InMemoryMarketSeriesSource::tick_at(size_t index, TickSample& out) const
{
    if (index >= rows_.size()) {
        out = TickSample {};
        return;
    }
    out = rows_[index];
}

bool
InMemoryMarketSeriesSource::load_from_backtest_csv(const std::string& path,
                                                   std::string* err_msg)
{
    rows_.clear();
    std::string contents;
    if (!OIIO::Filesystem::read_text_file(path, contents)) {
        if (err_msg)
            *err_msg = "could not read file";
        return false;
    }
    auto lines = OIIO::Strutil::splitsv(contents, "\n");
    std::vector<std::string> tokens;
    for (const auto& line_sv : lines) {
        std::string line = OIIO::Strutil::strip(line_sv);
        if (line.empty() || line[0] == '#')
            continue;
        split_csv_tokens(line, tokens);
        if (tokens.empty())
            continue;
        if (tokens.size() == 1 && tokens[0].empty())
            continue;

        if (OIIO::Strutil::iequals(tokens[0], "index")) {
            continue;
        }

        if (tokens.size() == 2) {
            TickSample s;
            s.dt     = OIIO::Strutil::from_string<float>(tokens[0]);
            s.spread = OIIO::Strutil::from_string<float>(tokens[1]);
            rows_.push_back(s);
            continue;
        }

        if (tokens.size() == 3) {
            TickSample s;
            s.unix_ts       = OIIO::Strutil::from_string<float>(tokens[0]);
            s.price_tick    = OIIO::Strutil::from_string<float>(tokens[1]);
            s.volume        = OIIO::Strutil::from_string<float>(tokens[2]);
            s.dt            = 1.f;
            s.spread        = 0.f;
            s.open_interest = 0.f;
            s.price_ma10    = s.price_tick;
            rows_.push_back(s);
            continue;
        }

        if (tokens.size() >= 6) {
            TickSample s;
            s.dt            = OIIO::Strutil::from_string<float>(tokens[1]);
            s.price_tick    = OIIO::Strutil::from_string<float>(tokens[2]);
            s.volume        = OIIO::Strutil::from_string<float>(tokens[3]);
            s.open_interest = OIIO::Strutil::from_string<float>(tokens[4]);
            s.spread        = OIIO::Strutil::from_string<float>(tokens[5]);
            s.price_ma10    = (tokens.size() >= 7)
                                  ? OIIO::Strutil::from_string<float>(tokens[6])
                                  : s.price_tick;
            rows_.push_back(s);
            continue;
        }
    }
    if (rows_.empty()) {
        if (err_msg)
            *err_msg = "no data rows";
        return false;
    }
    return true;
}

}  // namespace otl
