// SPDX-License-Identifier: BSD-3-Clause

#include "ManifestLoader.hpp"

#include <nlohmann/json.hpp>

#include <sstream>

namespace otl {

std::unordered_map<std::string, std::vector<const GetAttributeBinding*>>
bindingsByShaderNode(const std::vector<GetAttributeBinding>& bindings)
{
    std::unordered_map<std::string, std::vector<const GetAttributeBinding*>> out;
    for (const auto& b : bindings) {
        out[b.shader_node_id].push_back(&b);
    }
    return out;
}

bool ManifestLoader::parseJson(std::string_view json_text)
{
    view_ = ExecutionManifestView {};
    try {
        nlohmann::json j = nlohmann::json::parse(json_text);

        if (j.contains("strategy_name") && j["strategy_name"].is_string())
            view_.strategy_name = j["strategy_name"].get<std::string>();
        if (j.contains("version") && j["version"].is_string())
            view_.version = j["version"].get<std::string>();

        if (j.contains("execution_order") && j["execution_order"].is_array()) {
            for (const auto& x : j["execution_order"]) {
                if (x.is_string())
                    view_.execution_order.push_back(x.get<std::string>());
            }
        }

        if (j.contains("nodes") && j["nodes"].is_array()) {
            for (const auto& n : j["nodes"]) {
                ManifestNode mn;
                mn.id         = n.value("id", "");
                mn.family     = n.value("family", "");
                mn.node_type  = n.value("node_type", "");
                mn.scope      = n.value("scope", "");
                if (n.contains("osl_file") && !n["osl_file"].is_null()) {
                    if (n["osl_file"].is_string())
                        mn.osl_file = n["osl_file"].get<std::string>();
                }
                if (n.contains("params") && n["params"].is_object()) {
                    for (auto it = n["params"].begin(); it != n["params"].end();
                         ++it) {
                        if (it.value().is_string())
                            mn.params[it.key()] = it.value().get<std::string>();
                    }
                }
                view_.nodes.push_back(std::move(mn));
            }
        }

        if (j.contains("getattribute_bindings")
            && j["getattribute_bindings"].is_array()) {
            for (const auto& b : j["getattribute_bindings"]) {
                GetAttributeBinding g;
                g.shader_node_id   = b.value("shader_node_id", "");
                g.sink_socket      = b.value("sink_socket", "");
                g.upstream_node_id = b.value("upstream_node_id", "");
                g.source_socket    = b.value("source_socket", "");
                g.kind             = b.value("kind", "");
                g.stream_id        = b.value("stream_id", "");
                if (b.contains("fallback_vector") && b["fallback_vector"].is_array()) {
                    const auto& a = b["fallback_vector"];
                    if (a.size() >= 3) {
                        g.has_fallback_vector   = true;
                        g.fallback_vector[0]    = a[0].get<float>();
                        g.fallback_vector[1]    = a[1].get<float>();
                        g.fallback_vector[2]    = a[2].get<float>();
                    }
                }
                if (b.contains("fallback_multivector") && b["fallback_multivector"].is_array()) {
                    const auto& a = b["fallback_multivector"];
                    if (a.size() >= 8) {
                        g.has_fallback_multivector = true;
                        for (size_t i = 0; i < 8; ++i)
                            g.fallback_multivector[i] = a[i].get<float>();
                    }
                }
                view_.getattribute_bindings.push_back(std::move(g));
            }
        }

        if (j.contains("data_sources") && j["data_sources"].is_object()) {
            for (auto it = j["data_sources"].begin(); it != j["data_sources"].end();
                 ++it) {
                if (it.value().is_string())
                    view_.data_sources[it.key()] = it.value().get<std::string>();
            }
        }

        if (j.contains("probe_targets") && j["probe_targets"].is_array()) {
            for (const auto& t : j["probe_targets"]) {
                ProbeTarget p;
                p.probe_node_id     = t.value("probe_node_id", "");
                p.upstream_node_id  = t.value("upstream_node_id", "");
                p.source_socket     = t.value("source_socket", "");
                p.sink_socket       = t.value("sink_socket", "");
                if (t.contains("log") && t["log"].is_boolean())
                    p.log = t["log"].get<bool>();
                else
                    p.log = true;
                view_.probe_targets.push_back(std::move(p));
            }
        }

        if (j.contains("shader_layer_connections")
            && j["shader_layer_connections"].is_array()) {
            for (const auto& c : j["shader_layer_connections"]) {
                ShaderLayerConnection sc;
                sc.from_layer_id = c.value("from", "");
                if (sc.from_layer_id.empty() && c.contains("from_layer")
                    && c["from_layer"].is_string())
                    sc.from_layer_id = c["from_layer"].get<std::string>();
                sc.to_layer_id = c.value("to", "");
                if (sc.to_layer_id.empty() && c.contains("to_layer")
                    && c["to_layer"].is_string())
                    sc.to_layer_id = c["to_layer"].get<std::string>();
                sc.from_socket = c.value("from_socket", "");
                sc.to_socket   = c.value("to_socket", "");
                view_.shader_layer_connections.push_back(std::move(sc));
            }
        }

        return true;
    } catch (const std::exception&) {
        view_ = ExecutionManifestView {};
        return false;
    }
}

std::vector<const GetAttributeBinding*>
ManifestLoader::bindingsForShader(std::string_view shader_node_id) const
{
    std::vector<const GetAttributeBinding*> out;
    for (const auto& b : view_.getattribute_bindings) {
        if (b.shader_node_id == shader_node_id)
            out.push_back(&b);
    }
    return out;
}

std::optional<std::unordered_map<std::string, std::vector<const GetAttributeBinding*>>>
ManifestLoader::shaderIndex() const
{
    return bindingsByShaderNode(view_.getattribute_bindings);
}

}  // namespace otl
