# SPDX-License-Identifier: BSD-3-Clause
# OTL_Core — manifest runner for MarketLab (JSON → stdout log / future JIT).

include (GNUInstallDirs)

include (FetchContent)
set (JSON_BuildTests OFF CACHE INTERNAL "")
set (JSON_Install OFF CACHE INTERNAL "")
FetchContent_Declare (
    nlohmann_json
    GIT_REPOSITORY https://github.com/nlohmann/json.git
    GIT_TAG v3.11.3
    GIT_SHALLOW TRUE
)
FetchContent_MakeAvailable (nlohmann_json)

add_executable (
    OTL_Core
    main.cpp
    ${CMAKE_SOURCE_DIR}/src/otl_bridge/ManifestLoader.cpp
)
target_include_directories (
    OTL_Core PRIVATE "${CMAKE_SOURCE_DIR}/src"
)
target_link_libraries (OTL_Core PRIVATE nlohmann_json::nlohmann_json)
set_property (TARGET OTL_Core PROPERTY OUTPUT_NAME OTL_Core)

install (TARGETS OTL_Core RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR})
