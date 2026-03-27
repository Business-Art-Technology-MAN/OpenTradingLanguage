// SPDX-License-Identifier: BSD-3-Clause
// Execution context for OTL_Core: manifest view + I/O options + optional run hooks.

#pragma once

#include <OTL/otl_host_io.h>

namespace otl {

struct ExecutionManifestView;

/// Optional hooks for logging, telemetry, or UI (no trading policy).
class IRunRecorder {
public:
    virtual ~IRunRecorder() = default;
    /// Called once after `MarketShadingRun::init` completes (success or failure).
    virtual void on_init_complete(int exit_code, const char* manifest_path)
    {
        (void)exit_code;
        (void)manifest_path;
    }
};

/// Bundles inputs for `MarketShadingRun::init` so embedders do not thread many parameters.
/// `view` must remain valid for the lifetime of the run.
struct MarketRunContext {
    const ExecutionManifestView* view   = nullptr;
    MarketShadingInitOptions io {};
    IRunRecorder* recorder              = nullptr;
};

}  // namespace otl
