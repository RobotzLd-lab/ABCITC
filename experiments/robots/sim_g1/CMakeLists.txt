cmake_minimum_required(VERSION 3.1.3)
project(sim_g1)

find_package(catkin REQUIRED)

catkin_package()

catkin_install_python(PROGRAMS python_g1.py measurement_g1_scene.py g1_dual_arm_replay.py
  DESTINATION ${CATKIN_PACKAGE_BIN_DESTINATION})

install(DIRECTORY launch DESTINATION ${CATKIN_PACKAGE_SHARE_DESTINATION}
  PATTERN "setup_assistant.launch" EXCLUDE)
install(DIRECTORY config scene DESTINATION ${CATKIN_PACKAGE_SHARE_DESTINATION})
