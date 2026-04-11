// SPDX-License-Identifier: BSD-3-Clause

#include <OTL/otl_csv_sink.h>

#include <filesystem>
#include <iomanip>
#include <system_error>

namespace otl {

namespace {

void
write_csv_string_field(std::ostream& o, const char* s)
{
    if (!s) {
        o << "";
        return;
    }
    bool need_quote = false;
    for (const char* p = s; *p; ++p) {
        if (*p == ',' || *p == '"' || *p == '\n' || *p == '\r') {
            need_quote = true;
            break;
        }
    }
    if (!need_quote) {
        o << s;
        return;
    }
    o << '"';
    for (const char* p = s; *p; ++p) {
        if (*p == '"')
            o << "\"\"";
        else
            o << *p;
    }
    o << '"';
}

}  // namespace

CsvTickShaderSink::CsvTickShaderSink(const std::string& path, std::string* err_msg)
{
    namespace fs = std::filesystem;
    fs::path fp(path);
    std::error_code ec;
    if (fp.has_parent_path()) {
        fs::create_directories(fp.parent_path(), ec);
        if (ec) {
            if (err_msg)
                *err_msg = "could not create parent directory";
            return;
        }
    }
    auto f = std::make_unique<std::ofstream>(path, std::ios::out | std::ios::trunc);
    if (!f->is_open()) {
        if (err_msg)
            *err_msg = "could not open file for write";
        return;
    }
    *f << std::setprecision(9) << std::fixed;
    file_ = std::move(f);
}

CsvTickShaderSink::~CsvTickShaderSink() = default;

void
CsvTickShaderSink::on_tick(const ShaderTickOutput& out)
{
    if (!ok())
        return;

    std::ostream& o = *file_;

    if (!header_written_) {
        o << "tick_index,segment_index,feed_id,layer_id,output_param_name,closure_type";
        o << ",feed_unix_ts,feed_price,feed_volume,feed_open_interest,feed_dt,feed_spread,feed_price_ma10";
        for (int i = 0; i < out.num_float_components; ++i)
            o << ",out_" << i;
        o << '\n';
        header_written_ = true;
    }

    o << out.tick_index << ',' << out.segment_index << ',';
    write_csv_string_field(o, out.feed_id);
    o << ',';
    write_csv_string_field(o, out.layer_id);
    o << ',';
    write_csv_string_field(o, out.output_param_name);
    o << ',';
    write_csv_string_field(o, out.closure_type ? out.closure_type : "");
    o << ',' << out.feed_unix_ts << ',' << out.feed_price << ',' << out.feed_volume << ','
      << out.feed_open_interest << ',' << out.feed_dt << ',' << out.feed_spread << ','
      << out.feed_price_ma10;

    if (out.values && out.num_float_components > 0) {
        for (int i = 0; i < out.num_float_components; ++i)
            o << ',' << out.values[i];
    }
    o << '\n';
}

}  // namespace otl
