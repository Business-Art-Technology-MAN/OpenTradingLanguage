// SPDX-License-Identifier: BSD-3-Clause
// Writes ITickShaderSink::on_tick to a CSV (shader outputs + feed columns). Optional
// OTL_Core CLI: --output-signals <path>. Position/P&L are not computed here.

#pragma once

#include <OTL/otl_host_io.h>

#include <fstream>
#include <memory>
#include <string>

namespace otl {

/// Appends one row per tick: tick_index, segment_index, feed_id, layer_id,
/// output_param_name, closure_type, feed_*, out_0..out_{n-1}.
/// Safe for subprocess / file handoff to Python. Not thread-safe.
class CsvTickShaderSink final : public ITickShaderSink {
public:
    /// Opens `path` for write (truncates). On failure, `ok()` is false and `err_msg` set.
    explicit CsvTickShaderSink(const std::string& path, std::string* err_msg = nullptr);
    ~CsvTickShaderSink() override;

    CsvTickShaderSink(const CsvTickShaderSink&)            = delete;
    CsvTickShaderSink& operator=(const CsvTickShaderSink&) = delete;

    bool ok() const { return static_cast<bool>(file_ && file_->is_open()); }

    void on_tick(const ShaderTickOutput& out) override;

private:
    std::unique_ptr<std::ofstream> file_;
    bool header_written_ = false;
};

}  // namespace otl
