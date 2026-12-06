# S-01 装车与井下画面的开源游戏参考

核对日期为 2026 年 11 月 22 日。下列游戏分别用于研究设备接触和井下画面的可读性。MineSim 的采场尺度、设备匹配和教学载量仍由项目的工程说明定义。本次参考限于阅读公开实现与制作说明。

## Rigs of Rods · 检查铲斗怎样越过车厢边沿

这款车辆物理沙盒包含重型机械。车辆定义的 `submesh/cab` 可以标出有接触作用的三角面，`contacters` 标出可能与其他车辆或载荷接触的节点。官方示例还展示了独立于外观的隐形碰撞面。源码 `PointColDetector::UpdateInterPoint` 先用车辆包围盒筛选候选对象，再收集和更新接触节点。[车辆定义手册](https://docs.rigsofrods.org/vehicle-creation/fileformat-truck/#submesh) · [接触点检测源码](https://raw.githubusercontent.com/RigsOfRods/rigs-of-rods/master/source/main/physics/collision/PointColDetector.cpp)

对 S-01，最值得借鉴的是用车厢真实的上沿和侧壁检查运动中的斗齿、斗底和举升臂。验证应覆盖越沿、倾卸、收斗和退车途中。可分别在空车和接近满载时观察斗口投影是否仍在车厢内，回程是否能越过刚堆高的矿石。

主项目说明列出的核心程序许可为 GPLv3 或更新版本，社区车辆和场景按各自作者的许可发布。[项目及社区资源许可说明](https://github.com/RigsOfRods/rigs-of-rods#license)

## SuperTuxKart · 从装车湾看清铲斗、货厢与岩壁

可从竞速游戏的 The Old Mine 赛道观察地下行驶时的视野。官方灯具指南把点光源放在灯具模型的局部位置，允许分别设置颜色、强度和照射距离。材质指南区分发光表面和照亮周围物体的光源，并说明了法线贴图在低面数模型上补充表面细节的用途。[The Old Mine 赛道](https://online.supertuxkart.net/addons.php?type=tracks&name=the-old-mine) · [灯具库制作](https://www.supertuxkart.net/Making_Library_Nodes%3A_Lights) · [材质制作](https://www.supertuxkart.net/Materials)

对 S-01，可固定装车湾机位，看铲斗经过车厢上沿时两条轮廓能否分开，看路面与两侧围岩能否在相同照明下辨认。调灯时同时观察受光面、背光面和远处巷壁。SuperTuxKart 的美术调试模式提供侧视、顶视、法线显示与最近灯源的即时调节，可作为后续画面校验方法的参照。[美术调试指南](https://www.supertuxkart.net/Artist_Debug_Mode)

项目代码按 GPLv3 发布。官方插件站展示的 The Old Mine 修订 2 标注赛道与贴图为 CC BY-SA 3.0，并另列灯具纹理的作者与来源。若以后引入游戏美术，应按选中的文件记录作者、版本、来源及许可。[程序与美术的许可说明](https://supertuxkart.net/Licensing) · [该赛道的资源声明](https://online.supertuxkart.net/addons.php?type=tracks&name=the-old-mine)
