# SPDX-License-Identifier: BSD-3-Clause
# OTL --output-signals regression: examples/run_smoke_signals_regression.py

if (TARGET OTL_Core)
    find_program (OTL_PYTHON3 python3)
    if (OTL_PYTHON3)
        set (OTL_SMOKE_CSV "${CMAKE_BINARY_DIR}/otl_smoke_signals_ctest.csv")
        add_test (
            NAME otl_smoke_signals
            COMMAND ${OTL_PYTHON3}
                ${CMAKE_SOURCE_DIR}/examples/run_smoke_signals_regression.py
                --src-root ${CMAKE_SOURCE_DIR}
                --oslc $<TARGET_FILE:oslc>
                --otl-core $<TARGET_FILE:OTL_Core>
                --out-csv ${OTL_SMOKE_CSV}
        )
        set_tests_properties (
            otl_smoke_signals
            PROPERTIES
                LABELS "integration;signals"
                WORKING_DIRECTORY ${CMAKE_SOURCE_DIR}
        )

        set (OTL_STACK_CSV "${CMAKE_BINARY_DIR}/otl_stack_fixture_ctest.csv")
        add_test (
            NAME otl_stack_fixture
            COMMAND ${OTL_PYTHON3}
                ${CMAKE_SOURCE_DIR}/marketlab/testdata/run_stack_fixture_test.py
                --src-root ${CMAKE_SOURCE_DIR}
                --oslc $<TARGET_FILE:oslc>
                --otl-core $<TARGET_FILE:OTL_Core>
                --out-csv ${OTL_STACK_CSV}
        )
        set_tests_properties (
            otl_stack_fixture
            PROPERTIES
                LABELS "integration;otl_core;stack"
                WORKING_DIRECTORY ${CMAKE_SOURCE_DIR}
        )

        set (OTL_OFFSET_CSV "${CMAKE_BINARY_DIR}/otl_offset_regression_test.csv")
        add_test (
            NAME otl_offset_history
            COMMAND ${OTL_PYTHON3}
                ${CMAKE_SOURCE_DIR}/examples/run_otl_offset_regression.py
                --src-root ${CMAKE_SOURCE_DIR}
                --oslc $<TARGET_FILE:oslc>
                --otl-core $<TARGET_FILE:OTL_Core>
                --out-csv ${OTL_OFFSET_CSV}
        )
        set_tests_properties (
            otl_offset_history
            PROPERTIES
                LABELS "integration;otl_offset"
                WORKING_DIRECTORY ${CMAKE_SOURCE_DIR}
        )
    else ()
        message (STATUS "examples: python3 not found — otl_smoke_signals test disabled")
    endif ()
endif ()
