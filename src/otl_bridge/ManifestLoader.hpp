// SPDX-License-Identifier: BSD-3-Clause
// OTL / Market Lab — load ExecutionManifest JSON and bind getattribute stream_ids for OSL.
//
// Consumes JSON from graph_engine.ExecutionManifest.to_dict() (Python). Used by OTL_Core.

#pragma once

#include <optional>
#include <string>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace otl {

struct GetAttributeBinding {
    std::string shader_node_id;
    std::string sink_socket;
    std::string upstream_node_id;
    std::string source_socket;
    std::string kind;       // e.g. "vector3", "multivector", "bundle", "scalar"
    std::string stream_id;  // "{upstream_node_id}__{source_socket}"
};

struct ProbeTarget {
    std::string probe_node_id;
    std::string upstream_node_id;
    std::string source_socket;
    std::string sink_socket;
    bool log{true};
};

/// Per-node metadata from `ExecutionManifest.nodes` (Python `ManifestNode`).
struct ManifestNode {
    std::string id;
    std::string family;
    std::string node_type;
    std::string scope;
    std::string osl_file;  ///< empty if not an OSL node
    /// Node parameter bag (e.g. `price_volume_time_stream` → name used in getattribute).
    std::unordered_map<std::string, std::string> params;
};

struct ExecutionManifestView {
    std::string strategy_name;
    std::string version;
    std::vector<std::string> execution_order;
    std::vector<ManifestNode> nodes;
    std::vector<GetAttributeBinding> getattribute_bindings;
    /// data_provider node id -> resolved path string (from UMS params.data_path)
    std::unordered_map<std::string, std::string> data_sources;
    /// Edges into visualizer_probe / data_probe nodes — host logs upstream values
    std::vector<ProbeTarget> probe_targets;
};

/// Build a map: shader node id -> all bindings targeting that shader’s OSL inputs.
std::unordered_map<std::string, std::vector<const GetAttributeBinding*>>
bindingsByShaderNode(const std::vector<GetAttributeBinding>& bindings);

class ManifestLoader {
public:
    /// Parse manifest JSON (keys from Python `ExecutionManifest.to_dict()`).
    bool parseJson(std::string_view json_text);

    const ExecutionManifestView& view() const { return view_; }

    const std::vector<std::string>& executionOrder() const
    {
        return view_.execution_order;
    }
    const std::vector<GetAttributeBinding>& bindings() const
    {
        return view_.getattribute_bindings;
    }
    const std::vector<ProbeTarget>& probeTargets() const
    {
        return view_.probe_targets;
    }
    const std::unordered_map<std::string, std::string>& dataSources() const
    {
        return view_.data_sources;
    }
    const std::vector<ManifestNode>& nodes() const { return view_.nodes; }

    std::vector<const GetAttributeBinding*>
    bindingsForShader(std::string_view shader_node_id) const;

    std::optional<std::unordered_map<std::string, std::vector<const GetAttributeBinding*>>>
    shaderIndex() const;

private:
    ExecutionManifestView view_;
};

}  // namespace otl
