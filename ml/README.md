# concrete-1  模型说明与复现

这是用于**裸露混凝土近景**的二分类纹理提示模型。浏览器在用户指定的正方形选区运行一个小型梯度提升树集成，不需要外部推理服务。输出只有疑似线状纹理或信号不明确。没有目标检测框、裂缝分割、宽度测量、房屋安全等级或适居判断。照片上的框是用户选择的区域。

## 数据和许可

原始数据来源和下列照片、分组信息使用 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 许可。保留作者、来源和变更说明。原作者没有为本应用背书。训练时解码、转灰度、缩放、提取特征并拟合参数。仓库只分发模型参数和一张未修改的样片，不包含大批原图。模型参数 `public/vision/concrete.json` 也按 CC BY 4.0 提供，署名 SBHS-AI 项目并保留下列数据归属。

| 来源 | 实际用途 |
| --- | --- |
| Çağlar Fırat Özgenel (2019). [Concrete Crack Images for Classification, v2](https://doi.org/10.17632/5y9wdsg2zt.2). Mendeley Data. [下载镜像](https://www.kaggle.com/datasets/theweekendgardner/surface-crack-detection) | METU 校园原始 458 幅图像切分为 40,000 张 227×227 小图。排除标签冲突和标记为重复的样本，保留 38,391 张。网页样片 `public/vision/example.jpg` 为 Positive/00002.jpg，来自验证集，仅作演示。 |
| Rajan Das Gupta (2026). [Surface Crack Detection: Patch Groups & Folds](https://www.kaggle.com/datasets/rajandasguptaml/surface-crack-detection-patch-groups-and-folds) | 读取 crack_patches.csv 的分组、重复、标签冲突信息。对照原文件校验和。分组是推断结果，无法保证完全排除同源相邻切片。 |
| Maguire, M., Dorafshan, S., & Thomas, R. J. (2018). [SDNET2018](https://digitalcommons.usu.edu/all_datasets/48/). Utah State University. [DOI](https://doi.org/10.15142/T3TD19) · [下载镜像](https://www.kaggle.com/datasets/aniruddhsharma/structural-defects-network-concrete-crack-images) | 只取墙面 18,138 张 256×256 切片，按 72 个来源图编号分组，不混入桥面和路面。 |
| Almashakbeh, Y., Alelaimat, R. A., & Al-Majali, R. (2026). [HU-CP: A Patch-Level Concrete Crack Dataset of Walls and Pavements with Record-Level Splits](https://doi.org/10.5281/zenodo.23836570). Zenodo. | 只用清洗表中的 18,148 张 W 类墙面切片作为外部测试，包含该数据集自带的所有分区。完全不参与训练和阈值选择。 |

按 METU 数据说明补充引用 Özgenel, Ç. F. & Gönenç Sorguç, A. (2018), *Performance Comparison of Pretrained Convolutional Neural Networks on Crack Detection in Buildings*, ISARC, Berlin。另见 Zhang, L., Yang, F., Zhang, Y. D. & Zhu, Y. J. (2016), [Road crack detection using deep convolutional neural network](https://doi.org/10.1109/ICIP.2016.7533052), ICIP。

## 方法

1. METU 采用已有 grouped_fold，SDNET 按文件名首段编号对 5 取余。两者均用 2、3、4 训练，1 验证，0 测试。各有 23,019 和 10,836 张训练样本。数据加载顺序固定。
2. 灰度 256×256 后降采样到 128×128。网页使用 Canvas 渲染选区，再做灰度与 2×2 均值。训练使用 Pillow。浏览器的图像解码、重采样和用户图片压缩可能带来偏差。
3. 训练和推理共用 [features.js](../public/vision/features.js)。计算四个尺度、七种尺度与采样间距组合上的局部梯度、相对两侧更暗或更亮的响应、分位数和八邻域连通性，得到 448 维向量。
4. 使用 140 棵直方图梯度提升树，每棵最多 15 个叶节点。两个来源分别平衡正负类，训练总权重 METU 13,500，SDNET 20,000。随机种子 71。
5. 只用验证集选择提示阈值。取两套验证集负样本分数的第 95 百分位中较大者，再向上取至三位小数，本次为 0.630。该阈值用于控制提示频率，分数没有做风险或置信度校准。
6. [audit.json](audit.json) 记录了 74,677 张预处理图像的重复检查和质量门控。发现一对 SDNET 训练集内部相同输入，保留原权重。没有完全相同的灰度输入跨分区。这无法排除近似重复或同场景偏差。

## 测试结果

[完整指标](metrics.json) 来自浏览器使用的 JavaScript 打分函数，计算对象为预处理后的切片。每张切片算一个样本，彼此可能相关。下表不含网页质量筛选。表中“阳性”指原始数据标注裂纹。

| 数据 | 样本 | 真阳 | 假阳 | 漏检 | 真阴 | 召回率 | 精确率 | 特异度 | ROC AUC |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| METU 留出 | 7,678 | 3,911 | 9 | 16 | 3,742 | 99.59% | 99.77% | 99.76% | 0.99990 |
| SDNET 墙面留出 | 3,774 | 501 | 177 | 265 | 2,831 | 65.40% | 73.89% | 94.12% | 0.86859 |
| HU-CP 独立墙面 | 18,148 | 5,312 | 1,438 | 464 | 10,934 | 91.97% | 78.70% | 88.38% | 0.96260 |

在同一份特征输入上，Python 与 JavaScript 对 METU 和 SDNET 全部 56,529 个分数的最大绝对差为 2.23×10⁻¹⁶ 以内。网页对选区短边不足 160 像素、极暗、过曝或纹理过少的情况会跳过识别。这些是启发式质量条件。在上述预处理切片上，HU-CP 有 58 个负样本因纹理过少被跳过，三个测试分区的真阳与假阳数没有改变。

**应用边界**　复杂墙面数据上的漏检明显。涂料、接缝、阴影、砖墙、非建筑物、手机全景和低光环境均可能产生错误。没有经过中国自建房现场采集的手机样本验证，没有专业鉴定机构评审。结果不能外推为房屋级准确率。优先级由现场问答单独决定，模型没有降低优先级的权限。

## 复现

普通使用无需训练。复现环境为 Node 24.24.0、Python 3.13.9、NumPy 2.3.5、Pillow 13.0.0、scikit-learn 1.7.2、SciPy 1.16.3。导出器读取 scikit-learn 的内部树结构，换版本时需重新验证一致性。预留约 3 GB 空间。以下命令在仓库根目录运行，以 `../sbhs-data` 代表单独的数据目录。脚本不联网、不执行下载包内代码。

将各来源下载的压缩包按下表放置，不需要手动解压。镜像重新打包后整体校验和可能不同。

| 文件名 | 内容 | 本次压缩包 SHA-256 |
| --- | --- | --- |
| metu.zip | Positive 与 Negative | fa6594d9544c8670bc48bd5ce351cb70857860c01d38cdb3f15e91f6cadfdf22 |
| groups.zip | METU 分组表 | ba598a33612a7bf6631bdf4d6d18e605165ee5fb4b157cdb832a9dc089317452 |
| sdnet.zip | SDNET2018，包含 Walls 目录 | 337dda8b2fc247727c8001fbe8b12972fc7a6f6a37574aeaa98ebde3c9070b07 |
| hu.zip | HU_CP_W.zip | 55c8c9b091d9554164c4ed1f0427758c002a2f248ee418cccb9be679e653c808 |
| hu_meta.zip | HU_CP_tables_README_audit.zip | a36055fc0885122b3625bef0d87f424a214911f2b2f983a3b051331f9a8e5afb |

```sh
python ml/prepare.py ../sbhs-data metu sdnet hu
node ml/extract.mjs ../sbhs-data metu sdnet hu
python ml/train.py ../sbhs-data
node ml/score.mjs ../sbhs-data metu sdnet hu
python ml/train.py ../sbhs-data --evaluate
node ml/audit.mjs ../sbhs-data
```

训练会重写模型 JSON，评估会重写本目录的两份指标 JSON。生产使用前应另行建立独立的手机实拍评测，按房屋和采集者分组，保留失败样本，并记录质量拒绝比例。
