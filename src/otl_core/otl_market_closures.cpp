// SPDX-License-Identifier: BSD-3-Clause
// OTL — closure layouts for market / portfolio kernels (composed as closure color Ci).

#include <OTL/otl_market_closures.h>

#include <OSL/genclosure.h>
#include <OSL/oslclosure.h>
#include <OSL/oslexec.h>

using namespace OSL;

namespace {

// High IDs — do not overlap testshade simplerend ClosureIDs (1 … ~16).
enum OtlMarketClosureIDs : int {
    OTL_MARKET_SIGNAL_ID       = 10001,
    OTL_MARKET_PORTFOLIO_ID    = 10002,
    OTL_SIGNAL_ID              = 10003,
    OTL_HRP_NODE_ID            = 10004,
    OTL_PORTFOLIO_INTENT_ID    = 10005,
};

/// Directional / magnitude alpha (symbolic; host may interpret Ci tree).
struct OtlMarketSignalParams {
    Vec3 direction;
    float conviction;
};

/// Final weight vector + risk budget (e.g. for risk-parity-style synthesis).
struct OtlMarketPortfolioParams {
    Vec3 weights;
    float risk_budget;
};

/// HRP leaf: scalar weight + direction (order matches stdosl `signal`).
struct OtlSignalParams {
    float weight;
    Vec3 direction;
};

/// Binary HRP combine: two subtree closures + parity blend ratio.
struct OtlHrpNodeParams {
    ClosureColor* left;
    ClosureColor* right;
    float parity_ratio;
};

/// Root: single closure tree (e.g. balanced HRP output).
struct OtlPortfolioIntentParams {
    ClosureColor* final_tree;
};

}  // namespace

namespace otl {

static OtlExtraClosureRegistrar g_extra_registrar = nullptr;

void
otl_set_extra_closure_registrar(OtlExtraClosureRegistrar fn)
{
    g_extra_registrar = fn;
}

OtlExtraClosureRegistrar
otl_get_extra_closure_registrar()
{
    return g_extra_registrar;
}

void
otl_register_market_closures(ShadingSystem* shadingsys)
{
    if (!shadingsys)
        return;

    enum { MaxParams = 32 };
    struct Entry {
        const char* name;
        int id;
        ClosureParam params[MaxParams];
    };

    const Entry builtins[] = {
        { "market_signal",
          OTL_MARKET_SIGNAL_ID,
          { CLOSURE_VECTOR_PARAM(OtlMarketSignalParams, direction),
            CLOSURE_FLOAT_PARAM(OtlMarketSignalParams, conviction),
            CLOSURE_FINISH_PARAM(OtlMarketSignalParams) } },
        { "market_portfolio",
          OTL_MARKET_PORTFOLIO_ID,
          { CLOSURE_VECTOR_PARAM(OtlMarketPortfolioParams, weights),
            CLOSURE_FLOAT_PARAM(OtlMarketPortfolioParams, risk_budget),
            CLOSURE_FINISH_PARAM(OtlMarketPortfolioParams) } },
        { "signal",
          OTL_SIGNAL_ID,
          { CLOSURE_FLOAT_PARAM(OtlSignalParams, weight),
            CLOSURE_VECTOR_PARAM(OtlSignalParams, direction),
            CLOSURE_FINISH_PARAM(OtlSignalParams) } },
        { "hrp_node",
          OTL_HRP_NODE_ID,
          { CLOSURE_CLOSURE_PARAM(OtlHrpNodeParams, left),
            CLOSURE_CLOSURE_PARAM(OtlHrpNodeParams, right),
            CLOSURE_FLOAT_PARAM(OtlHrpNodeParams, parity_ratio),
            CLOSURE_FINISH_PARAM(OtlHrpNodeParams) } },
        { "portfolio_intent",
          OTL_PORTFOLIO_INTENT_ID,
          { CLOSURE_CLOSURE_PARAM(OtlPortfolioIntentParams, final_tree),
            CLOSURE_FINISH_PARAM(OtlPortfolioIntentParams) } },
    };

    for (const auto& b : builtins)
        shadingsys->register_closure(b.name, b.id, b.params, nullptr, nullptr);

    if (g_extra_registrar)
        g_extra_registrar(shadingsys);
}

}  // namespace otl
