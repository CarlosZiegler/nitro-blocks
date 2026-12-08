# The shared chart core's JNI adapter. It joins the runtime library itself, so its exported `Java_`
# symbols load with it; the core it calls is compiled from `cpp/` into the KitControls target.
target_sources(NitroUIRuntime PRIVATE "${CMAKE_CURRENT_LIST_DIR}/jni/KitChartCoreJni.cpp")
target_include_directories(NitroUIRuntime PRIVATE "${CMAKE_CURRENT_LIST_DIR}/../cpp/include")
target_include_directories(KitControls PUBLIC "${CMAKE_CURRENT_LIST_DIR}/../cpp/include")
# The ChartSamplesStore hybrid (cpp/store) is compiled by the cpp/ glob; its header has its own root.
target_include_directories(KitControls PUBLIC "${CMAKE_CURRENT_LIST_DIR}/../cpp/store/include")
