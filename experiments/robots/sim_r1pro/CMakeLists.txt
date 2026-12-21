cmake_minimum_required(VERSION 3.1.3)
project(sim_r1pro)

find_package(catkin REQUIRED)

catkin_package()

catkin_install_python(PROGRAMS python_r1pro.py carry_cylinders.py measurement_r1pro_scene.py
  DESTINATION ${CATKIN_PACKAGE_BIN_DESTINATION})

install(DIRECTORY launch DESTINATION ${CATKIN_PACKAGE_SHARE_DESTINATION}
  PATTERN "setup_assistant.launch" EXCLUDE)
install(DIRECTORY config DESTINATION ${CATKIN_PACKAGE_SHARE_DESTINATION})
