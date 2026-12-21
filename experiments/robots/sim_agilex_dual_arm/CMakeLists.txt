cmake_minimum_required(VERSION 3.1.3)
project(sim_agilex_dual_arm)

find_package(catkin REQUIRED)

catkin_package()

catkin_install_python(PROGRAMS python_agilex_dual_arm.py measurement_agilex_dual_arm_scene.py
  python_trajGen.py python_trajGen_v1.py
  DESTINATION ${CATKIN_PACKAGE_BIN_DESTINATION})

install(DIRECTORY launch DESTINATION ${CATKIN_PACKAGE_SHARE_DESTINATION}
  PATTERN "setup_assistant.launch" EXCLUDE)
install(DIRECTORY config scene DESTINATION ${CATKIN_PACKAGE_SHARE_DESTINATION})
install(FILES README.md README_trajectory.md README_measurement_scene.md README_legacy.md README_v1.md requirements.txt agilex_dual_arm.scene
  DESTINATION ${CATKIN_PACKAGE_SHARE_DESTINATION})
