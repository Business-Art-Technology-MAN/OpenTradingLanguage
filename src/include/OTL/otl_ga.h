// Open Trading Language — Conformal Geometric Algebra helpers
// SPDX-License-Identifier: BSD-3-Clause

#pragma once

#include <cmath>

#include <OSL/oslconfig.h>

/// OTL / CGA layout for `OSL::Dual8` / `multivector` (eight floats, fixed basis).
///
/// Slots 0–3 hold the raw market chart variables. Slots 4–6 carry the usual
/// conformal null-frame partners (Minkowski plane {e₀, e∞}); slot 7 is reserved
/// for extensions (e.g. an extra blade or normalization), zero in `lift`.
///
/// Metric convention (Dorst / Hestenes style): assume e₀ · e∞ = −1 so that
/// the **conformal origin** null vector n_o = e₀ − ½ e∞ satisfies n_o² = 0.
///
/// `lift` uses the same null pairing for the embedded direction defined by
/// (p, v, t, vol): Euclidean squared norm q = p² + v² + t² + vol² appears as
/// the e∞ coefficient ½ q alongside unit e₀, matching the standard point
/// representation X = x + ½ x² e∞ + … in 1D CGA generalized to this 4-tuple
/// as the “spatial” part in slots 0–3.

namespace OTL {

/// Index layout (0-based) for `Dual8::v[]`.
enum Multivector8Basis : int {
    EUCL_P   = 0,  ///< price (or primary coordinate)
    EUCL_V   = 1,  ///< volume / flow
    EUCL_T   = 2,  ///< time coordinate
    EUCL_VOL = 3,  ///< volatility (or fourth chart variable)
    E0       = 4,  ///< e₀ (timelike / Minkowski axis partner)
    EINF     = 5,  ///< e∞ (null infinity)
    WEIGHT   = 6,  ///< squared magnitude q = ‖(p,v,t,vol)‖² (redundant with einf for bookkeeping)
    AUX      = 7,  ///< reserved (0 in `lift`)
};

/// Map four market scalars into the fixed 8-float conformal multivector.
/// Fills v[0..3] with (p, v, t, vol), sets v[E0]=1, v[EINF]=½·q, v[WEIGHT]=q,
/// v[AUX]=0, with q = p²+v²+t²+vol².
OSL_HOSTDEVICE inline OSL::Dual8
lift(float p, float v, float t, float vol)
{
    OSL::Dual8 m{};
    const float q = p * p + v * v + t * t + vol * vol;
    m.v[EUCL_P]   = p;
    m.v[EUCL_V]   = v;
    m.v[EUCL_T]   = t;
    m.v[EUCL_VOL] = vol;
    m.v[E0]       = 1.0f;
    m.v[EINF]     = 0.5f * q;
    m.v[WEIGHT]   = q;
    m.v[AUX]      = 0.0f;
    return m;
}

/// Conformal **origin** as a null vector: n_o = e₀ − ½ e∞ (all Euclidean slots 0).
OSL_HOSTDEVICE inline OSL::Dual8
null_vector()
{
    OSL::Dual8 n{};
    n.v[E0]   = 1.0f;
    n.v[EINF] = -0.5f;
    return n;
}

/// Exterior product \(a \wedge b\) treating `Dual8::v[i]` as the coefficient of
/// an orthonormal basis vector \(e_i\) in \(\mathbb{R}^8\) (computational basis;
/// slot names above are OTL/CGA **documentation** for data lifting, not a
/// metric specialization here).
///
/// For grade-1 inputs \(a=\sum_i a_i e_i\), \(b=\sum_j b_j e_j\):
/// \(a \wedge b = \sum_{i<j}(a_i b_j - a_j b_i)\, e_i \wedge e_j\).
/// That space is 28-dimensional; `out` stores the **first eight** bivector
/// coordinates in lexicographic blade order:
/// \(e_0\!\wedge e_1 \ldots e_0\!\wedge e_7,\, e_1\!\wedge e_2\).
OSL_HOSTDEVICE inline void
wedge_multivector8(OSL::Dual8& out, const OSL::Dual8& a, const OSL::Dual8& b)
{
    const float* va = a.v;
    const float* vb = b.v;
    for (int k = 0; k < 7; ++k)
        out.v[k] = va[0] * vb[k + 1] - va[k + 1] * vb[0];
    out.v[7] = va[1] * vb[2] - va[2] * vb[1];
}

/// Conformal metric inner product on the fixed `{e₁,e₂,e₃,e₄, e₀, e∞}` subspace
/// (indices `EUCL_*`, `E0`, `EINF`). Euclidean axes are orthonormal with
/// \(e_i\cdot e_i=1\); null partners satisfy \(e_0\cdot e_\infty=-1\) (Dorst /
/// Hestenes style, matching `lift` / comments above). Components `WEIGHT` and
/// `AUX` are **not** part of this bilinear form (they are bookkeeping slots).
OSL_HOSTDEVICE inline float
conformal_metric_inner_multivector8(const OSL::Dual8& a, const OSL::Dual8& b)
{
    const float* va = a.v;
    const float* vb = b.v;
    return va[EUCL_P] * vb[EUCL_P] + va[EUCL_V] * vb[EUCL_V]
           + va[EUCL_T] * vb[EUCL_T] + va[EUCL_VOL] * vb[EUCL_VOL]
           - va[E0] * vb[EINF] - va[EINF] * vb[E0];
}

/// Shader `dot(a,b)` for two `multivector` values: **squared conformal distance**
/// between chart lifts in the sense
/// \(\lVert x-y\rVert^2 = -2\,(X\cdot Y)\) for the metric above when \(X,Y\) are
/// consistent point embeddings (e.g. from `lift`).
OSL_HOSTDEVICE inline float
dot_multivector8(const OSL::Dual8& a, const OSL::Dual8& b)
{
    return -2.0f * conformal_metric_inner_multivector8(a, b);
}

/// **Geometric product** in **Cl(3)** (three anticommuting generators with
/// \(e_1^2=e_2^2=e_3^2=+1\)), using the **fixed 8-blade basis** stored in
/// `Dual8::v[0..7]`:
///
/// | `v[i]` | Blade (Cl(3) geometric product) |
/// |-------:|-----------------------------------|
/// | 0 | scalar |
/// | 1 | \(e_1\) (same slot as `EUCL_P` in chart data) |
/// | 2 | \(e_2\) (`EUCL_V`) |
/// | 3 | \(e_3\) (`EUCL_T`) |
/// | 4 | \(e_1 e_2\) |
/// | 5 | \(e_2 e_3\) |
/// | 6 | \(e_1 e_3\) |
/// | 7 | \(e_1 e_2 e_3\) |
///
/// So a **pure** basis vector \(e_1\) is `multivector(0,1,0,0,0,0,0,0)`, not a
/// nonzero in `v[0]` (that slot is the scalar part of this Clifford basis).
///
/// **Note:** Full **Cl(4,1) CGA** does not fit in eight floats. The conformal
/// **metric** \(e_0\cdot e_\infty=-1\) is implemented for **inner product /
/// distance** in `conformal_metric_inner_multivector8` / `dot_multivector8` on
/// the chart + null slots; this product is the **spatial Clifford** product
/// on the Cl(3) part of the same storage. `WEIGHT` / `AUX` participate here as
/// the \(e_1 e_3\) and trivector slots in this basis (not as separate CGA
/// metadata in the product).
/// Bitmask for each `Dual8` storage index under the Cl(3) blade map used by
/// `geometric_product_m8m8` (bits = \(e_1,e_2,e_3\)).
OSL_HOSTDEVICE inline unsigned
geometric_product_m8m8_basis_mask(int storage_index)
{
    static const unsigned char kMask[8] = { 0, 1, 2, 4, 3, 6, 5, 7 };
    return (unsigned)kMask[storage_index & 7];
}

OSL_HOSTDEVICE inline int geometric_product_m8m8_mask_to_comp(unsigned m)
{
    switch (m) {
    case 0: return 0;
    case 1: return 1;
    case 2: return 2;
    case 4: return 3;
    case 3: return 4;
    case 6: return 5;
    case 5: return 6;
    case 7: return 7;
    default: return -1;
    }
}

/// One basis-blade product: storage indices `bi` × `bj` → output storage index
/// and sign (±1). Used by the runtime helper and by LLVM codegen.
OSL_HOSTDEVICE inline void geometric_product_m8m8_pair(int bi, int bj,
                                                         int& out_index,
                                                         float& sign)
{
    unsigned ma = geometric_product_m8m8_basis_mask(bi);
    unsigned mb = geometric_product_m8m8_basis_mask(bj);

    int seq[6];
    int ns = 0;
    for (int bit = 0; bit < 3; ++bit) {
        if (ma & (1u << bit))
            seq[ns++] = bit;
    }
    for (int bit = 0; bit < 3; ++bit) {
        if (mb & (1u << bit))
            seq[ns++] = bit;
    }
    sign = 1.0f;
    for (int i = 0; i < ns; ++i) {
        for (int j = 0; j + 1 < ns; ++j) {
            if (seq[j] > seq[j + 1]) {
                int t        = seq[j];
                seq[j]       = seq[j + 1];
                seq[j + 1]   = t;
                sign         = -sign;
            }
        }
    }
    unsigned outm = 0;
    for (int i = 0; i < ns;) {
        if (i + 1 < ns && seq[i] == seq[i + 1]) {
            i += 2;
        } else {
            outm |= (1u << seq[i]);
            ++i;
        }
    }
    out_index = geometric_product_m8m8_mask_to_comp(outm);
}

OSL_HOSTDEVICE inline void
geometric_product_m8m8(OSL::Dual8& out, const OSL::Dual8& a,
                       const OSL::Dual8& b)
{
    float acc[8] = { 0, 0, 0, 0, 0, 0, 0, 0 };

    for (int bi = 0; bi < 8; ++bi) {
        float ca = a.v[bi];
        if (ca == 0.0f)
            continue;
        for (int bj = 0; bj < 8; ++bj) {
            float cb = b.v[bj];
            if (cb == 0.0f)
                continue;
            int ok;
            float sgn;
            geometric_product_m8m8_pair(bi, bj, ok, sgn);
            if (ok >= 0)
                acc[ok] += sgn * ca * cb;
        }
    }
    for (int i = 0; i < 8; ++i)
        out.v[i] = acc[i];
}

/// **Rotor** in Cl(3): \(R = \cos(\theta/2) + \sin(\theta/2)\,\hat{B}\) with
/// \(\hat{B}\) the **unit** bivector built from components in slots **4,5,6**
/// (\(e_1e_2\), \(e_2e_3\), \(e_1e_3\)). Other input slots are ignored.
///
/// **Wedge note:** `wedge_multivector8` uses a **different** 8-slot encoding
/// (lex bivectors in \(\mathbb R^8\)). For a pure \(e_1\wedge e_2\) term from
/// wedging axis 1 and 2, that coefficient appears in **slot 7** of the wedge
/// result; this helper copies that into the Cl(3) \(e_1e_2\) slot so `rotor`
/// can follow `^^` in the common 2-blade case.
OSL_HOSTDEVICE inline void
repack_wedge_b12_for_rotor(OSL::Dual8& dst, const OSL::Dual8& wedge_out)
{
    dst       = OSL::Dual8{};
    dst.v[4]  = wedge_out.v[7];  // e1∧e2 in lex wedge pack → Cl(3) \(e_1e_2\) slot
}

OSL_HOSTDEVICE inline void
rotor_multivector8(OSL::Dual8& out, const OSL::Dual8& b, float angle)
{
    float b12 = b.v[4];
    float b23 = b.v[5];
    float b13 = b.v[6];
    float n2  = b12 * b12 + b23 * b23 + b13 * b13;
    out       = OSL::Dual8{};
    if (n2 < 1e-36f) {
        out.v[0] = 1.0f;
        return;
    }
    float invn = 1.0f / std::sqrt(n2);
    float hc   = std::cos(0.5f * angle);
    float hs   = std::sin(0.5f * angle);
    out.v[0]   = hc;
    out.v[4]   = hs * b12 * invn;
    out.v[5]   = hs * b23 * invn;
    out.v[6]   = hs * b13 * invn;
}

/// Unit **Cl(3)** pseudoscalar \(I = e_1 e_2 e_3\) in the `geometric_product_m8m8`
/// basis (storage index 7). This is the top blade of the embedded Cl(3) model in
/// `Dual8`; it is **not** a full \(\mathbb R^8\) / `Cl(4,1)` pseudoscalar (which
/// would not fit this 8-float encoding).
///
/// In this algebra \(I^2 = -1\), so \(I^{-1} = -I\).
OSL_HOSTDEVICE inline OSL::Dual8
unit_pseudoscalar_I()
{
    OSL::Dual8 I{};
    I.v[7] = 1.0f;
    return I;
}

/// \(I^{-1}\) for the unit pseudoscalar above (Cl(3,+): \(I^{-1} = -I\)).
OSL_HOSTDEVICE inline OSL::Dual8
inverse_pseudoscalar_I()
{
    OSL::Dual8 inv{};
    inv.v[7] = -1.0f;
    return inv;
}

/// Dual \(A^* = A I^{-1}\) using the **geometric product** (same as a right
/// contraction with \(I^{-1}\) on this fixed Cl(3) basis). This matches the usual
/// computational dual when the “dot” with \(I^{-1}\) is realized via the
/// Clifford product.
OSL_HOSTDEVICE inline void
dual_multivector8(OSL::Dual8& out, const OSL::Dual8& a)
{
    const OSL::Dual8 Iinv = inverse_pseudoscalar_I();
    geometric_product_m8m8(out, a, Iinv);
}

/// Convenience alias for `dual_multivector8`.
OSL_HOSTDEVICE inline void
dual(OSL::Dual8& out, const OSL::Dual8& a)
{
    dual_multivector8(out, a);
}

/// **Join** (union of spans): exterior product in the \(\mathbb R^8\) lexical
/// basis (`wedge_multivector8`), assuming inputs are linearly independent grade-1
/// vectors in that model.
OSL_HOSTDEVICE inline void
join_m8m8(OSL::Dual8& out, const OSL::Dual8& a, const OSL::Dual8& b)
{
    wedge_multivector8(out, a, b);
}

/// **Meet** via De Morgan dual: \(A \vee B = (A^* \wedge B^*)^*\) with
/// \(A^* = A I^{-1}\) from `dual_multivector8` and \(\wedge\) from
/// `wedge_multivector8`.
OSL_HOSTDEVICE inline void
meet_m8m8(OSL::Dual8& out, const OSL::Dual8& a, const OSL::Dual8& b)
{
    OSL::Dual8 da, db, w;
    dual_multivector8(da, a);
    dual_multivector8(db, b);
    wedge_multivector8(w, da, db);
    dual_multivector8(out, w);
}

/// Euclidean \(L^2\) squared norm of the eight stored coefficients (used for
/// rotor normalization in the fixed 8-float layout).
OSL_HOSTDEVICE inline float
l2_norm_squared_8(const OSL::Dual8& m)
{
    float s = 0.0f;
    for (int i = 0; i < 8; ++i)
        s += m.v[i] * m.v[i];
    return s;
}

/// **Market rotor:** geometric product \(R = b a\) (maps from state \(a\) toward
/// \(b\) in the Cl(3) `geometric_product_m8m8` basis), then **coefficient**
/// normalization so \(\sum_i R_i^2 = 1\) when nonzero. If the product vanishes,
/// returns the scalar identity multivector.
OSL_HOSTDEVICE inline void
get_market_rotor(OSL::Dual8& out, const OSL::Dual8& a, const OSL::Dual8& b)
{
    geometric_product_m8m8(out, b, a);
    const float n2 = l2_norm_squared_8(out);
    if (n2 < 1e-40f) {
        out       = OSL::Dual8{};
        out.v[0]  = 1.0f;
        return;
    }
    const float inv = 1.0f / std::sqrt(n2);
    for (int i = 0; i < 8; ++i)
        out.v[i] *= inv;
}

/// **Friction:** ratio of exterior-product magnitude (change) to conformal inner
/// magnitude (stability). Uses `wedge_multivector8` and
/// `conformal_metric_inner_multivector8`; denominator is guarded.
OSL_HOSTDEVICE inline float
get_market_friction(const OSL::Dual8& a, const OSL::Dual8& b)
{
    if (l2_norm_squared_8(a) < 1e-30f)
        return 0.0f;  // no prior manifold state (e.g. first backtest tick)
    OSL::Dual8 w {};
    wedge_multivector8(w, a, b);
    float wm2 = 0.0f;
    for (int i = 0; i < 8; ++i)
        wm2 += w.v[i] * w.v[i];
    float wm = std::sqrt(wm2 > 0.0f ? wm2 : 0.0f);
    // Lexical `wedge_multivector8` can vanish when both inputs have v[0]==0 (e.g. OTL
    // market lifts); fall back to coefficient delta magnitude as "change."
    if (wm < 1e-20f) {
        float d2 = 0.0f;
        for (int i = 0; i < 8; ++i) {
            const float d = a.v[i] - b.v[i];
            d2 += d * d;
        }
        wm = std::sqrt(d2 > 0.0f ? d2 : 0.0f);
    }
    const float inner = std::fabs(conformal_metric_inner_multivector8(a, b));
    const float eps   = 1e-12f;
    return wm / (inner + eps);
}

/// **Manifold volume / energy:** magnitude of the Cl(3) pseudoscalar coefficient
/// (`v[7]` in `geometric_product_m8m8` / `unit_pseudoscalar_I` basis).
OSL_HOSTDEVICE inline float
get_manifold_volume(const OSL::Dual8& state)
{
    return std::fabs(state.v[7]);
}

}  // namespace OTL
