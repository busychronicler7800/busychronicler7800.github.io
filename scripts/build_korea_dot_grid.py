#!/usr/bin/env python3
"""
Generate `js/korea_dot_grid.js` — 3-level hierarchical South Korea dot-matrix engine:
  - Level 1 (Nation): low-density (~1,250 dots) with 17 Sido division & borders
  - Level 2 (Sido): medium-density (~600-1,100 dots) with Sigungu division & borders
  - Level 3 (Sigungu): high-density (~400-800 dots) with Eup/Myeon/Dong sub-zones & borders
Also preserves backward compatibility for legacy `KR_r_c` IDs and `snapToLandCell`.

Usage:
  python scripts/build_korea_dot_grid.py
"""
from __future__ import annotations

import json
from pathlib import Path

# Master coastline mask (verified accurate South Korea silhouette + major islands)
LAND_POLYGONS: dict[str, list[tuple[float, float]]] = {
    "mainland": [
        (37.76, 126.55), (37.70, 126.54), (37.62, 126.56), (37.56, 126.62),
        (37.48, 126.61), (37.42, 126.64), (37.34, 126.69), (37.25, 126.68),
        (37.16, 126.62), (37.07, 126.68), (37.01, 126.78), (36.94, 126.82),
        (36.93, 126.70), (36.97, 126.55), (36.95, 126.42),
        (36.88, 126.27), (36.80, 126.14), (36.70, 126.12), (36.60, 126.21),
        (36.53, 126.32), (36.61, 126.38), (36.54, 126.46), (36.44, 126.47),
        (36.32, 126.49), (36.18, 126.54), (36.05, 126.66), (35.99, 126.62),
        (35.84, 126.52), (35.70, 126.44), (35.61, 126.47), (35.53, 126.44),
        (35.42, 126.38), (35.29, 126.32),
        (35.18, 126.32), (35.07, 126.33), (34.96, 126.35), (34.86, 126.36),
        (34.77, 126.39), (34.81, 126.46), (34.70, 126.42),
        (34.62, 126.32), (34.48, 126.31), (34.36, 126.44), (34.30, 126.53),
        (34.38, 126.62), (34.50, 126.68), (34.56, 126.78), (34.48, 126.86),
        (34.42, 126.94), (34.52, 127.03), (34.62, 127.08),
        (34.52, 127.14), (34.44, 127.25), (34.46, 127.38), (34.58, 127.46),
        (34.72, 127.42), (34.80, 127.48),
        (34.74, 127.58), (34.62, 127.66), (34.58, 127.77), (34.72, 127.78),
        (34.86, 127.72), (34.94, 127.66), (34.95, 127.78), (34.88, 127.86),
        (34.94, 127.98), (35.02, 128.07), (34.94, 128.18), (34.86, 128.26),
        (34.82, 128.40), (34.92, 128.45), (35.05, 128.48), (35.15, 128.58),
        (35.11, 128.72), (35.08, 128.86),
        (35.06, 128.98), (35.10, 129.06), (35.16, 129.18), (35.28, 129.26),
        (35.37, 129.36), (35.50, 129.43), (35.64, 129.47), (35.78, 129.49),
        (35.93, 129.51), (36.06, 129.58), (36.08, 129.46), (36.03, 129.38),
        (36.14, 129.40),
        (36.32, 129.40), (36.50, 129.45), (36.68, 129.47), (36.86, 129.44),
        (37.04, 129.42), (37.22, 129.38), (37.36, 129.26),
        (37.50, 129.14), (37.65, 129.05), (37.80, 128.92), (37.95, 128.79),
        (38.12, 128.65), (38.28, 128.57), (38.44, 128.48), (38.58, 128.41),
        (38.61, 128.35),
        (38.52, 128.18), (38.40, 128.00), (38.30, 127.85), (38.28, 127.64),
        (38.31, 127.42), (38.30, 127.20), (38.24, 127.02), (38.13, 126.86),
        (38.01, 126.74), (37.91, 126.64), (37.82, 126.59),
    ],
    "jeju": [
        (33.24, 126.25), (33.22, 126.44), (33.23, 126.62), (33.27, 126.80),
        (33.34, 126.92), (33.44, 126.95), (33.52, 126.84), (33.56, 126.64),
        (33.54, 126.46), (33.48, 126.28), (33.38, 126.17), (33.29, 126.18),
    ],
    "geoje": [
        (34.72, 128.56), (34.74, 128.68), (34.84, 128.74), (34.96, 128.71),
        (35.01, 128.63), (34.94, 128.53), (34.82, 128.50),
    ],
    "namhae": [
        (34.72, 127.88), (34.73, 128.00), (34.82, 128.04), (34.91, 127.96),
        (34.89, 127.85), (34.80, 127.83),
    ],
    "ganghwa": [
        (37.60, 126.36), (37.61, 126.49), (37.71, 126.52), (37.79, 126.44),
        (37.77, 126.34), (37.68, 126.31),
    ],
    "yeongjong": [
        (37.43, 126.38), (37.44, 126.54), (37.50, 126.56), (37.52, 126.42),
    ],
    "jindo": [
        (34.37, 126.12), (34.38, 126.26), (34.48, 126.32), (34.55, 126.23),
        (34.51, 126.11),
    ],
    "wando": [
        (34.28, 126.64), (34.29, 126.76), (34.38, 126.78), (34.39, 126.66),
    ],
    "anmyeon": [
        (36.39, 126.31), (36.40, 126.39), (36.56, 126.37), (36.56, 126.29),
    ],
    "ulleung": [
        (37.44, 130.82), (37.44, 130.94), (37.54, 130.94), (37.54, 130.82),
    ],
    "dokdo": [
        (37.21, 131.83), (37.21, 131.90), (37.27, 131.90), (37.27, 131.83),
    ],
}

# 17 Official Sido definitions (priority order: metros first so they carve cleanly out of provinces)
SIDOS: list[dict] = [
    {"code": "11", "name": "서울특별시", "short": "서울"},
    {"code": "26", "name": "부산광역시", "short": "부산"},
    {"code": "27", "name": "대구광역시", "short": "대구"},
    {"code": "28", "name": "인천광역시", "short": "인천"},
    {"code": "29", "name": "광주광역시", "short": "광주"},
    {"code": "30", "name": "대전광역시", "short": "대전"},
    {"code": "31", "name": "울산광역시", "short": "울산"},
    {"code": "36", "name": "세종특별자치시", "short": "세종"},
    {"code": "41", "name": "경기도", "short": "경기"},
    {"code": "51", "name": "강원특별자치도", "short": "강원"},
    {"code": "43", "name": "충청북도", "short": "충북"},
    {"code": "44", "name": "충청남도", "short": "충남"},
    {"code": "52", "name": "전북특별자치도", "short": "전북"},
    {"code": "46", "name": "전라남도", "short": "전남"},
    {"code": "47", "name": "경상북도", "short": "경북"},
    {"code": "48", "name": "경상남도", "short": "경남"},
    {"code": "50", "name": "제주특별자치도", "short": "제주"},
]

# Approximate administrative boundary polygons (lat, lng) checked in priority order
SIDO_POLYS: list[tuple[str, list[tuple[float, float]]]] = [
    # Metros first
    ("11", [(37.43, 126.76), (37.43, 127.18), (37.70, 127.18), (37.70, 126.76)]),
    ("28", [(37.35, 126.25), (37.35, 126.76), (37.82, 126.76), (37.82, 126.25)]),
    ("26", [(35.02, 128.82), (35.02, 129.32), (35.34, 129.32), (35.34, 128.82)]),
    ("31", [(35.33, 128.98), (35.33, 129.52), (35.72, 129.52), (35.72, 128.98)]),
    ("27", [(35.65, 128.36), (35.65, 128.80), (36.02, 128.80), (36.02, 128.36)]),
    ("29", [(35.05, 126.68), (35.05, 127.04), (35.27, 127.04), (35.27, 126.68)]),
    ("30", [(36.18, 127.24), (36.18, 127.56), (36.49, 127.56), (36.49, 127.24)]),
    ("36", [(36.40, 127.13), (36.40, 127.40), (36.73, 127.40), (36.73, 127.13)]),
    # Jeju
    ("50", [(33.10, 126.00), (33.10, 127.10), (33.70, 127.10), (33.70, 126.00)]),
    # Gyeonggi
    ("41", [
        (36.90, 126.62), (36.90, 127.42), (37.05, 127.68), (37.36, 127.80),
        (37.75, 127.62), (38.05, 127.45), (38.30, 127.32), (38.30, 126.55),
        (37.75, 126.55), (37.35, 126.62),
    ]),
    # Gangwon
    ("51", [
        (37.05, 127.68), (37.05, 129.45), (38.70, 129.45), (38.70, 127.25),
        (38.10, 127.45), (37.75, 127.62), (37.36, 127.80),
    ]),
    # Chungbuk
    ("43", [
        (36.02, 127.55), (36.02, 128.12), (36.70, 128.56), (37.26, 128.62),
        (37.26, 127.65), (36.95, 127.40), (36.42, 127.40),
    ]),
    # Chungnam
    ("44", [
        (35.98, 126.00), (35.98, 127.60), (36.96, 127.60), (36.96, 126.00),
    ]),
    # Jeonbuk
    ("52", [
        (35.30, 126.15), (35.30, 127.95), (36.12, 127.95), (36.12, 126.15),
    ]),
    # Jeonnam
    ("46", [
        (34.10, 125.95), (34.10, 127.88), (35.42, 127.88), (35.42, 125.95),
    ]),
    # Gyeongbuk (incl. Ulleungdo/Dokdo)
    ("47", [
        (35.62, 127.92), (35.62, 132.05), (37.65, 132.05), (37.65, 128.45),
        (37.18, 128.40), (36.72, 127.92),
    ]),
    # Gyeongnam
    ("48", [
        (34.60, 127.72), (34.60, 129.30), (35.88, 129.30), (35.88, 127.72),
    ]),
]

# Real Sigungu centers across all 17 Sido: (sigungu_code, name, lat, lng)
SIGUNGUS: dict[str, list[tuple[str, str, float, float]]] = {
    "11": [
        ("11110", "종로구", 37.5730, 126.9794), ("11140", "중구", 37.5636, 126.9975),
        ("11170", "용산구", 37.5326, 126.9906), ("11200", "성동구", 37.5633, 127.0369),
        ("11215", "광진구", 37.5385, 127.0823), ("11230", "동대문구", 37.5744, 127.0396),
        ("11260", "중랑구", 37.6066, 127.0927), ("11290", "성북구", 37.5894, 127.0167),
        ("11305", "강북구", 37.6396, 127.0257), ("11320", "도봉구", 37.6688, 127.0471),
        ("11350", "노원구", 37.6542, 127.0568), ("11380", "은평구", 37.6027, 126.9291),
        ("11410", "서대문구", 37.5791, 126.9368), ("11440", "마포구", 37.5663, 126.9016),
        ("11470", "양천구", 37.5170, 126.8665), ("11500", "강서구", 37.5510, 126.8495),
        ("11530", "구로구", 37.4955, 126.8874), ("11545", "금천구", 37.4569, 126.8955),
        ("11560", "영등포구", 37.5264, 126.8962), ("11590", "동작구", 37.5124, 126.9393),
        ("11620", "관악구", 37.4784, 126.9516), ("11650", "서초구", 37.4837, 127.0324),
        ("11680", "강남구", 37.5172, 127.0473), ("11710", "송파구", 37.5145, 127.1059),
        ("11740", "강동구", 37.5301, 127.1238),
    ],
    "26": [
        ("26110", "중구", 35.1060, 129.0324), ("26140", "서구", 35.0979, 129.0243),
        ("26170", "동구", 35.1293, 129.0454), ("26200", "영도구", 35.0912, 129.0679),
        ("26230", "부산진구", 35.1631, 129.0532), ("26260", "동래구", 35.2048, 129.0837),
        ("26290", "남구", 35.1365, 129.0844), ("26320", "북구", 35.1972, 128.9904),
        ("26350", "해운대구", 35.1631, 129.1635), ("26380", "사하구", 35.1045, 128.9748),
        ("26410", "금정구", 35.2430, 129.0921), ("26440", "강서구", 35.2122, 128.9806),
        ("26470", "연제구", 35.1762, 129.0798), ("26500", "수영구", 35.1456, 129.1131),
        ("26530", "사상구", 35.1526, 128.9912), ("26710", "기장군", 35.2446, 129.2223),
    ],
    "27": [
        ("27110", "중구", 35.8693, 128.6062), ("27140", "동구", 35.8866, 128.6356),
        ("27170", "서구", 35.8719, 128.5592), ("27200", "남구", 35.8459, 128.5978),
        ("27230", "북구", 35.8858, 128.5829), ("27260", "수성구", 35.8581, 128.6306),
        ("27290", "달서구", 35.8299, 128.5328), ("27710", "달성군", 35.7746, 128.4314),
    ],
    "28": [
        ("28110", "중구", 37.4738, 126.6217), ("28140", "동구", 37.4739, 126.6432),
        ("28177", "미추홀구", 37.4636, 126.6505), ("28185", "연수구", 37.4102, 126.6783),
        ("28200", "남동구", 37.4474, 126.7315), ("28237", "부평구", 37.5070, 126.7219),
        ("28245", "계양구", 37.5374, 126.7377), ("28260", "서구", 37.5454, 126.6760),
        ("28710", "강화군", 37.7465, 126.4881), ("28720", "영종·옹진", 37.4602, 126.4407),
    ],
    "29": [
        ("29110", "동구", 35.1462, 126.9231), ("29140", "서구", 35.1520, 126.8895),
        ("29155", "남구", 35.1329, 126.9025), ("29170", "북구", 35.1742, 126.9121),
        ("29200", "광산구", 35.1395, 126.7937),
    ],
    "30": [
        ("30110", "동구", 36.3120, 127.4549), ("30140", "중구", 36.3257, 127.4214),
        ("30170", "서구", 36.3554, 127.3838), ("30200", "유성구", 36.3622, 127.3561),
        ("30230", "대덕구", 36.3468, 127.4157),
    ],
    "31": [
        ("31110", "중구", 35.5695, 129.3328), ("31140", "남구", 35.5446, 129.3301),
        ("31170", "동구", 35.5048, 129.4167), ("31200", "북구", 35.5826, 129.3611),
        ("31710", "울주군", 35.5223, 129.2423),
    ],
    "36": [
        ("36110", "세종시", 36.4800, 127.2890),
    ],
    "41": [
        ("41110", "수원시", 37.2636, 127.0286), ("41130", "성남시", 37.4201, 127.1265),
        ("41150", "의정부시", 37.7381, 127.0337), ("41170", "안양시", 37.3943, 126.9568),
        ("41190", "부천시", 37.5034, 126.7660), ("41210", "광명시", 37.4786, 126.8644),
        ("41220", "평택시", 36.9921, 127.1129), ("41270", "안산시", 37.3219, 126.8309),
        ("41280", "고양시", 37.6584, 126.8320), ("41360", "남양주시", 37.6360, 127.2165),
        ("41390", "시흥시", 37.3800, 126.8030), ("41450", "하남시", 37.5393, 127.2148),
        ("41460", "용인시", 37.2411, 127.1776), ("41480", "파주시", 37.7599, 126.7802),
        ("41500", "이천시", 37.2723, 127.4348), ("41550", "안성시", 37.0079, 127.2797),
        ("41570", "김포시", 37.6152, 126.7156), ("41590", "화성시", 37.1995, 126.8312),
        ("41610", "광주시", 37.4294, 127.2550), ("41630", "양주시", 37.7853, 127.0459),
        ("41650", "포천시", 37.8949, 127.2004), ("41670", "여주시", 37.2983, 127.6373),
        ("41800", "연천군", 38.0965, 127.0749), ("41820", "가평군", 37.8315, 127.5096),
        ("41830", "양평군", 37.4912, 127.4876),
    ],
    "51": [
        ("51110", "춘천시", 37.8813, 127.7298), ("51130", "원주시", 37.3422, 127.9202),
        ("51150", "강릉시", 37.7519, 128.8761), ("51170", "동해시", 37.5247, 129.1143),
        ("51190", "태백시", 37.1641, 128.9856), ("51210", "속초시", 38.2070, 128.5918),
        ("51230", "삼척시", 37.4499, 129.1653), ("51720", "홍천군", 37.6970, 127.8887),
        ("51730", "횡성군", 37.4917, 127.9850), ("51750", "영월군", 37.1836, 128.4618),
        ("51760", "평창군", 37.3708, 128.3903), ("51770", "정선군", 37.3806, 128.6608),
        ("51780", "철원군", 38.1467, 127.3132), ("51790", "화천군", 38.1062, 127.7082),
        ("51800", "양구군", 38.1099, 127.9899), ("51810", "인제군", 38.0697, 128.1704),
        ("51820", "고성군", 38.3806, 128.4678), ("51830", "양양군", 38.0754, 128.6189),
    ],
    "43": [
        ("43110", "청주시", 36.6424, 127.4890), ("43130", "충주시", 36.9910, 127.9260),
        ("43150", "제천시", 37.1326, 128.1910), ("43720", "보은군", 36.4895, 127.7295),
        ("43730", "옥천군", 36.3065, 127.5713), ("43740", "영동군", 36.1750, 127.7835),
        ("43750", "진천군", 36.8554, 127.4355), ("43760", "괴산군", 36.8154, 127.7866),
        ("43770", "음성군", 36.9403, 127.6905), ("43800", "단양군", 36.9845, 128.3655),
    ],
    "44": [
        ("44130", "천안시", 36.8151, 127.1139), ("44150", "공주시", 36.4466, 127.1190),
        ("44180", "보령시", 36.3335, 126.6129), ("44200", "아산시", 36.7898, 127.0018),
        ("44210", "서산시", 36.7845, 126.4503), ("44230", "논산시", 36.1872, 127.0987),
        ("44270", "당진시", 36.8898, 126.6458), ("44710", "금산군", 36.1086, 127.4883),
        ("44760", "부여군", 36.2757, 126.9098), ("44770", "서천군", 36.0803, 126.6913),
        ("44790", "청양군", 36.4591, 126.8022), ("44800", "홍성군", 36.6013, 126.6608),
        ("44810", "예산군", 36.6826, 126.8452), ("44825", "태안군", 36.7456, 126.2981),
    ],
    "52": [
        ("52110", "전주시", 35.8242, 127.1480), ("52130", "군산시", 35.9677, 126.7366),
        ("52140", "익산시", 35.9483, 126.9576), ("52180", "정읍시", 35.5699, 126.8560),
        ("52190", "남원시", 35.4164, 127.3904), ("52210", "김제시", 35.8036, 126.8807),
        ("52710", "완주군", 35.9048, 127.1620), ("52720", "진안군", 35.7918, 127.4248),
        ("52730", "무주군", 36.0068, 127.6608), ("52740", "장수군", 35.6473, 127.5215),
        ("52750", "임실군", 35.6177, 127.2890), ("52770", "순창군", 35.3745, 127.1376),
        ("52790", "고창군", 35.4358, 126.7021), ("52800", "부안군", 35.7317, 126.7332),
    ],
    "46": [
        ("46110", "목포시", 34.8118, 126.3922), ("46130", "여수시", 34.7604, 127.6622),
        ("46150", "순천시", 34.9507, 127.4872), ("46170", "나주시", 35.0161, 126.7108),
        ("46230", "광양시", 34.9407, 127.6959), ("46710", "담양군", 35.3212, 126.9882),
        ("46720", "곡성군", 35.2820, 127.2920), ("46730", "구례군", 35.2025, 127.4628),
        ("46770", "고흥군", 34.6112, 127.2849), ("46780", "보성군", 34.7715, 127.0801),
        ("46790", "화순군", 35.0645, 126.9866), ("46800", "장흥군", 34.6817, 126.9069),
        ("46810", "강진군", 34.6421, 126.7672), ("46820", "해남군", 34.5735, 126.5989),
        ("46830", "영암군", 34.8002, 126.6968), ("46840", "무안군", 34.9904, 126.4816),
        ("46860", "함평군", 35.0659, 126.5166), ("46870", "영광군", 35.2772, 126.5120),
        ("46880", "장성군", 35.3019, 126.7847), ("46890", "완도군", 34.3111, 126.7550),
        ("46900", "진도군", 34.4869, 126.2634), ("46910", "신안군", 34.8336, 126.1086),
    ],
    "47": [
        ("47110", "포항시", 36.0190, 129.3435), ("47130", "경주시", 35.8562, 129.2247),
        ("47150", "김천시", 36.1398, 128.1136), ("47170", "안동시", 36.5684, 128.7294),
        ("47190", "구미시", 36.1195, 128.3446), ("47210", "영주시", 36.8057, 128.6240),
        ("47230", "영천시", 35.9733, 128.9386), ("47250", "상주시", 36.4109, 128.1591),
        ("47280", "문경시", 36.5865, 128.1868), ("47290", "경산시", 35.8251, 128.7414),
        ("47730", "의성군", 36.3527, 128.6970), ("47750", "청송군", 36.4363, 129.0570),
        ("47770", "영덕군", 36.4151, 129.3653), ("47820", "청도군", 35.6474, 128.7340),
        ("47850", "칠곡군", 35.9954, 128.4017), ("47900", "예천군", 36.6577, 128.4526),
        ("47920", "봉화군", 36.8931, 128.7324), ("47930", "울진군", 36.9931, 129.4005),
        ("47940", "울릉·독도", 37.4844, 130.9057),
    ],
    "48": [
        ("48120", "창원시", 35.2280, 128.6811), ("48170", "진주시", 35.1802, 128.1076),
        ("48220", "통영시", 34.8544, 128.4332), ("48240", "사천시", 35.0038, 128.0642),
        ("48250", "김해시", 35.2285, 128.8894), ("48270", "밀양시", 35.5038, 128.7465),
        ("48310", "거제시", 34.8806, 128.6211), ("48330", "양산시", 35.3350, 129.0372),
        ("48730", "함안군", 35.2725, 128.4065), ("48740", "창녕군", 35.5446, 128.4923),
        ("48820", "고성군", 34.9731, 128.3222), ("48840", "남해군", 34.8377, 127.8924),
        ("48850", "하동군", 35.0672, 127.7513), ("48860", "산청군", 35.4156, 127.8735),
        ("48870", "함양군", 35.5205, 127.7252), ("48880", "거창군", 35.6868, 127.9095),
        ("48890", "합천군", 35.5666, 128.1658),
    ],
    "50": [
        ("50110", "제주시", 33.4996, 126.5312), ("50130", "서귀포시", 33.2541, 126.5601),
    ],
}

# Eup/Myeon/Dong sub-zone anchors for key sigungu
SUBZONES: dict[str, list[tuple[str, float, float]]] = {
    "46840": [  # 무안군
        ("무안읍", 34.9904, 126.4816),
        ("삼향읍·남악", 34.8194, 126.4622),
        ("일로읍", 34.8655, 126.5060),
        ("청계면", 34.9090, 126.4470),
        ("현경면", 35.0340, 126.4250),
        ("망운면·무안공항", 35.0120, 126.3650),
        ("해제면", 35.0980, 126.3320),
        ("몽탄면", 34.9220, 126.5340),
        ("운남면", 34.9480, 126.3650),
    ],
    "46110": [  # 목포시
        ("하당·옥암동", 34.8080, 126.4280),
        ("원도심·유달동", 34.7870, 126.3820),
        ("북항·산정동", 34.8220, 126.3780),
        ("용해·상동", 34.8140, 126.4040),
        ("평화광장·부주동", 34.7960, 126.4420),
    ],
    "11680": [  # 강남구
        ("삼성·청담동", 37.5150, 127.0580),
        ("역삼·강남역", 37.4980, 127.0280),
        ("압구정·신사동", 37.5260, 127.0280),
        ("대치·도곡동", 37.4940, 127.0570),
        ("수서·세곡동", 37.4820, 127.1010),
    ],
    "28185": [  # 인천 연수구
        ("송도국제도시", 37.3860, 126.6480),
        ("연수·청학동", 37.4160, 126.6780),
        ("옥련·동춘동", 37.4120, 126.6520),
        ("선학동", 37.4280, 126.7010),
    ],
    "26350": [  # 부산 해운대구
        ("해운대·우동", 35.1587, 129.1604),
        ("센텀시티", 35.1695, 129.1310),
        ("좌동·신시가지", 35.1710, 129.1770),
        ("송정동", 35.1790, 129.2000),
        ("반여·재송동", 35.1970, 129.1260),
    ],
    "50110": [  # 제주시
        ("연동·노형동", 33.4890, 126.4860),
        ("구제주·이도동", 33.4996, 126.5312),
        ("애월읍", 33.4620, 126.3280),
        ("조천읍", 33.5320, 126.6530),
        ("구좌읍", 33.5220, 126.8520),
        ("한림읍", 33.4100, 126.2650),
    ],
    "50130": [  # 서귀포시
        ("서귀포 동홍·중문", 33.2541, 126.5601),
        ("성산읍", 33.4380, 126.9200),
        ("표선면", 33.3260, 126.8320),
        ("대정읍", 33.2260, 126.2520),
        ("안덕면", 33.2580, 126.3320),
    ],
}


def point_in_poly(lat: float, lng: float, poly: list[tuple[float, float]]) -> bool:
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        yi, xi = poly[i]
        yj, xj = poly[j]
        if ((yi > lat) != (yj > lat)) and (
            lng < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi
        ):
            inside = not inside
        j = i
    return inside


def is_land(lat: float, lng: float) -> bool:
    return any(point_in_poly(lat, lng, poly) for poly in LAND_POLYGONS.values())


def assign_sido(lat: float, lng: float) -> str:
    # Special islands
    if lng >= 130.5:
        return "47"  # Ulleungdo/Dokdo -> Gyeongbuk
    if lat <= 33.75:
        return "50"  # Jeju
    for code, poly in SIDO_POLYS:
        if point_in_poly(lat, lng, poly):
            return code
    # Nearest sigungu fallback for coastal edge dots
    best_code = "41"
    best_d = 1e9
    for scode, items in SIGUNGUS.items():
        for _, _, slat, slng in items:
            d = (lat - slat) ** 2 + (lng - slng) ** 2
            if d < best_d:
                best_d = d
                best_code = scode
    return best_code


def main() -> None:
    # Build compact land polygon export for client-side Level 2 / Level 3 rasterizers
    LAT_MIN, LAT_MAX = 33.05, 38.68
    LNG_MIN, LNG_MAX = 124.55, 131.95
    # Low-density Level 1 grid (~9.2 km spacing -> ~1,200-1,350 dots)
    D_LAT_L1, D_LNG_L1 = 0.080, 0.098
    num_rows = int(round((LAT_MAX - LAT_MIN) / D_LAT_L1)) + 1
    num_cols = int(round((LNG_MAX - LNG_MIN) / D_LNG_L1)) + 1

    l1_dots = []
    l1_map: dict[tuple[int, int], str] = {}
    sido_counts: dict[str, int] = {s["code"]: 0 for s in SIDOS}

    for r in range(num_rows):
        lat = round(LAT_MIN + r * D_LAT_L1, 5)
        for c in range(num_cols):
            lng = round(LNG_MIN + c * D_LNG_L1, 5)
            if not is_land(lat, lng):
                continue
            sc = assign_sido(lat, lng)
            l1_dots.append([r, c, lat, lng, sc])
            l1_map[(r, c)] = sc
            sido_counts[sc] = sido_counts.get(sc, 0) + 1

    # Guarantee every metro/Sido has at least 1 dot at Level 1
    rep_centers = {
        "11": (37.5665, 126.9780), "26": (35.1796, 129.0756), "27": (35.8714, 128.6014),
        "28": (37.4563, 126.7052), "29": (35.1595, 126.8526), "30": (36.3504, 127.3845),
        "31": (35.5384, 129.3114), "36": (36.4800, 127.2890),
    }
    for sc, (clat, clng) in rep_centers.items():
        if sido_counts.get(sc, 0) == 0:
            r = int(round((clat - LAT_MIN) / D_LAT_L1))
            c = int(round((clng - LNG_MIN) / D_LNG_L1))
            if (r, c) not in l1_map:
                l1_dots.append([r, c, round(clat, 5), round(clng, 5), sc])
            l1_map[(r, c)] = sc
            sido_counts[sc] = 1

    # Print diagnostics
    print(f"LEVEL 1 NATION: rows={num_rows}, cols={num_cols}, total_dots={len(l1_dots)}")
    for s in SIDOS:
        print(f"  {s['code']} {s['name']:10s}: {sido_counts.get(s['code'], 0):3d} dots, {len(SIGUNGUS.get(s['code'], [])):2d} sigungus")
    print(f"TOTAL SIGUNGUS: {sum(len(v) for v in SIGUNGUS.values())}")

    js_payload = {
        "latMin": LAT_MIN,
        "latMax": LAT_MAX,
        "lngMin": LNG_MIN,
        "lngMax": LNG_MAX,
        "dLatL1": D_LAT_L1,
        "dLngL1": D_LNG_L1,
        "numRowsL1": num_rows,
        "numColsL1": num_cols,
        "sidos": SIDOS,
        "sidoPolys": SIDO_POLYS,
        "landPolys": list(LAND_POLYGONS.values()),
        "sigungus": {
            k: [[c, n, round(la, 4), round(ln, 4)] for c, n, la, ln in v]
            for k, v in SIGUNGUS.items()
        },
        "subzones": {
            k: [[n, round(la, 4), round(ln, 4)] for n, la, ln in v]
            for k, v in SUBZONES.items()
        },
        "l1Dots": l1_dots,
    }

    out_path = Path(__file__).resolve().parent.parent / "js" / "korea_dot_grid.js"
    data_json = json.dumps(js_payload, ensure_ascii=False, separators=(",", ":"))
    js_code = f"""// Auto-generated by scripts/build_korea_dot_grid.py
// 3-Level Hierarchical South Korea Dot-Matrix Engine (Nation / Sido / Sigungu)
(function (root) {{
  "use strict";
  const DATA = {data_json};

  const SIDO_MAP = new Map(DATA.sidos.map(s => [s.code, s]));
  const SIGUNGU_MAP = new Map();
  Object.keys(DATA.sigungus).forEach(sc => {{
    DATA.sigungus[sc].forEach(([code, name, lat, lng]) => {{
      SIGUNGU_MAP.set(code, {{ code, name, lat, lng, sidoCode: sc }});
    }});
  }});

  function pointInPoly(lat, lng, poly) {{
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {{
      const yi = poly[i][0], xi = poly[i][1];
      const yj = poly[j][0], xj = poly[j][1];
      if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi)) {{
        inside = !inside;
      }}
    }}
    return inside;
  }}

  function isLand(lat, lng) {{
    for (let i = 0; i < DATA.landPolys.length; i++) {{
      if (pointInPoly(lat, lng, DATA.landPolys[i])) return true;
    }}
    return false;
  }}

  function assignSido(lat, lng) {{
    if (lng >= 130.5) return "47";
    if (lat <= 33.75) return "50";
    for (let i = 0; i < DATA.sidoPolys.length; i++) {{
      const [sc, poly] = DATA.sidoPolys[i];
      if (pointInPoly(lat, lng, poly)) return sc;
    }}
    let best = "41", bestD = Infinity;
    Object.keys(DATA.sigungus).forEach(sc => {{
      DATA.sigungus[sc].forEach(([, , la, ln]) => {{
        const d = (lat - la) * (lat - la) + (lng - ln) * (lng - ln);
        if (d < bestD) {{ bestD = d; best = sc; }}
      }});
    }});
    return best;
  }}

  function assignSigungu(sidoCode, lat, lng) {{
    const list = DATA.sigungus[sidoCode];
    if (!list || list.length === 0) return {{ code: sidoCode + "000", name: (SIDO_MAP.get(sidoCode) || {{}}).short || sidoCode }};
    let best = list[0], bestD = Infinity;
    for (let i = 0; i < list.length; i++) {{
      const it = list[i];
      const d = (lat - it[2]) * (lat - it[2]) + (lng - it[3]) * (lng - it[3]);
      if (d < bestD) {{ bestD = d; best = it; }}
    }}
    return {{ code: best[0], name: best[1], lat: best[2], lng: best[3] }};
  }}

  function assignSubzone(sigunguCode, centerLat, centerLng, lat, lng) {{
    const list = DATA.subzones[sigunguCode];
    if (list && list.length > 0) {{
      let best = list[0], bestD = Infinity;
      for (let i = 0; i < list.length; i++) {{
        const d = (lat - list[i][1]) * (lat - list[i][1]) + (lng - list[i][2]) * (lng - list[i][2]);
        if (d < bestD) {{ bestD = d; best = list[i]; }}
      }}
      return best[0];
    }}
    const dLat = lat - centerLat;
    const dLng = lng - centerLng;
    if (Math.hypot(dLat, dLng) < 0.035) return "중심부";
    if (Math.abs(dLat) >= Math.abs(dLng)) return dLat >= 0 ? "북부 권역" : "남부 권역";
    return dLng >= 0 ? "동부 권역" : "서부 권역";
  }}

  function coordToRegion(lat, lng) {{
    const la = Number(lat), ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
    const sc = assignSido(la, ln);
    const sido = SIDO_MAP.get(sc) || {{ code: sc, name: sc, short: sc }};
    const sg = assignSigungu(sc, la, ln);
    const subzoneName = assignSubzone(sg.code, sg.lat ?? la, sg.lng ?? ln, la, ln);
    return {{
      sidoCode: sido.code,
      sidoName: sido.name,
      sidoShort: sido.short,
      sigunguCode: sg.code,
      sigunguName: sg.name,
      subzoneName
    }};
  }}

  function computeBorders(dots, groupFn) {{
    const lookup = new Map();
    for (let i = 0; i < dots.length; i++) {{
      const d = dots[i];
      lookup.set(d.r + "," + d.c, d);
    }}
    const segs = [];
    for (let i = 0; i < dots.length; i++) {{
      const d = dots[i];
      const g = groupFn(d);
      const right = lookup.get(d.r + "," + (d.c + 1));
      if (right && groupFn(right) !== g) {{
        segs.push([d.r - 0.5, d.c + 0.5, d.r + 0.5, d.c + 0.5]);
      }}
      const up = lookup.get((d.r + 1) + "," + d.c);
      if (up && groupFn(up) !== g) {{
        segs.push([d.r + 0.5, d.c - 0.5, d.r + 0.5, d.c + 0.5]);
      }}
    }}
    return segs;
  }}

  // Cached Level 1 Grid
  let _l1Cache = null;
  function getLevel1Grid() {{
    if (_l1Cache) return _l1Cache;
    const dots = DATA.l1Dots.map(([r, c, lat, lng, sc]) => {{
      const s = SIDO_MAP.get(sc) || {{ code: sc, name: sc, short: sc }};
      return {{
        id: "N_" + r + "_" + c,
        r, c, lat, lng,
        sidoCode: sc,
        sidoName: s.name,
        sidoShort: s.short,
        groupKey: sc,
        groupLabel: s.name
      }};
    }});
    const dotMap = new Map(dots.map(d => [d.id, d]));
    const rcMap = new Map(dots.map(d => [d.r + "," + d.c, d]));
    _l1Cache = {{
      level: "nation",
      numRows: DATA.numRowsL1,
      numCols: DATA.numColsL1,
      latMin: DATA.latMin,
      lngMin: DATA.lngMin,
      dLat: DATA.dLatL1,
      dLng: DATA.dLngL1,
      dots,
      dotMap,
      rcMap,
      borders: computeBorders(dots, d => d.sidoCode)
    }};
    return _l1Cache;
  }}

  // Cached Level 2 Grid (medium density for one Sido, with Sigungu borders)
  const _l2Cache = new Map();
  function getLevel2Grid(sidoCode) {{
    if (_l2Cache.has(sidoCode)) return _l2Cache.get(sidoCode);
    const sido = SIDO_MAP.get(sidoCode);
    if (!sido) return getLevel1Grid();

    // Estimate Sido bounding box from fine scan (0.04 deg)
    let minLa = 90, maxLa = -90, minLn = 180, maxLn = -180;
    for (let la = DATA.latMin; la <= DATA.latMax; la += 0.045) {{
      for (let ln = DATA.lngMin; ln <= DATA.lngMax; ln += 0.055) {{
        // Exclude distant Ulleungdo/Dokdo from Gyeongbuk main frame distortion only when computing bbox? Keep Ulleungdo inside!
        if (isLand(la, ln) && assignSido(la, ln) === sidoCode) {{
          if (la < minLa) minLa = la;
          if (la > maxLa) maxLa = la;
          if (ln < minLn) minLn = ln;
          if (ln > maxLn) maxLn = ln;
        }}
      }}
    }}
    // For single-city metros, ensure generous crisp frame around sigungu centers
    const sgList = DATA.sigungus[sidoCode] || [];
    sgList.forEach(([, , la, ln]) => {{
      if (la < minLa) minLa = la;
      if (la > maxLa) maxLa = la;
      if (ln < minLn) minLn = ln;
      if (ln > maxLn) maxLn = ln;
    }});
    if (minLa > maxLa) {{ minLa = 35.0; maxLa = 35.4; minLn = 126.8; maxLn = 127.2; }}

    const padLa = Math.max(0.03, (maxLa - minLa) * 0.08);
    const padLn = Math.max(0.04, (maxLn - minLn) * 0.08);
    minLa -= padLa; maxLa += padLa;
    minLn -= padLn; maxLn += padLn;

    // Target ~34-40 grid steps across longest dimension -> ~550-1,050 dots
    const spanLa = maxLa - minLa;
    const spanLn = (maxLn - minLn) * 0.81; // cos(36°) aspect adjustment
    const targetSteps = 38;
    const dLat = Math.max(0.008, Math.max(spanLa, spanLn) / targetSteps);
    const dLng = dLat / 0.81;

    const numRows = Math.max(12, Math.ceil((maxLa - minLa) / dLat) + 1);
    const numCols = Math.max(12, Math.ceil((maxLn - minLn) / dLng) + 1);

    const dots = [];
    for (let r = 0; r < numRows; r++) {{
      const lat = Number((minLa + r * dLat).toFixed(5));
      for (let c = 0; c < numCols; c++) {{
        const lng = Number((minLn + c * dLng).toFixed(5));
        if (!isLand(lat, lng)) continue;
        if (assignSido(lat, lng) !== sidoCode) continue;
        const sg = assignSigungu(sidoCode, lat, lng);
        dots.push({{
          id: "S_" + sidoCode + "_" + r + "_" + c,
          r, c, lat, lng,
          sidoCode,
          sidoName: sido.name,
          sidoShort: sido.short,
          sigunguCode: sg.code,
          sigunguName: sg.name,
          groupKey: sg.code,
          groupLabel: sido.short + " · " + sg.name
        }});
      }}
    }}
    // Fallback if tiny metro had tight polygon clip
    if (dots.length < 25) {{
      sgList.forEach(([code, name, la, ln]) => {{
        const r0 = Math.round((la - minLa) / dLat);
        const c0 = Math.round((ln - minLn) / dLng);
        for (let dr = -1; dr <= 1; dr++) {{
          for (let dc = -1; dc <= 1; dc++) {{
            const r = r0 + dr, c = c0 + dc;
            if (r < 0 || c < 0 || r >= numRows || c >= numCols) continue;
            dots.push({{
              id: "S_" + sidoCode + "_" + r + "_" + c,
              r, c,
              lat: Number((minLa + r * dLat).toFixed(5)),
              lng: Number((minLn + c * dLng).toFixed(5)),
              sidoCode, sidoName: sido.name, sidoShort: sido.short,
              sigunguCode: code, sigunguName: name,
              groupKey: code, groupLabel: sido.short + " · " + name
            }});
          }}
        }}
      }});
    }}

    const dotMap = new Map(dots.map(d => [d.id, d]));
    const rcMap = new Map(dots.map(d => [d.r + "," + d.c, d]));
    const grid = {{
      level: "sido",
      sidoCode,
      numRows, numCols,
      latMin: minLa, lngMin: minLn, dLat, dLng,
      dots, dotMap, rcMap,
      borders: computeBorders(dots, d => d.sigunguCode)
    }};
    _l2Cache.set(sidoCode, grid);
    return grid;
  }}

  // Cached Level 3 Grid (high density for one Sigungu, with Eup/Myeon/Dong sub-zones)
  const _l3Cache = new Map();
  function getLevel3Grid(sidoCode, sigunguCode) {{
    const key = sidoCode + ":" + sigunguCode;
    if (_l3Cache.has(key)) return _l3Cache.get(key);
    const sido = SIDO_MAP.get(sidoCode) || {{ code: sidoCode, name: sidoCode, short: sidoCode }};
    const sg = SIGUNGU_MAP.get(sigunguCode);
    if (!sg) return getLevel2Grid(sidoCode);

    const l2 = getLevel2Grid(sidoCode);
    let minLa = 90, maxLa = -90, minLn = 180, maxLn = -180;
    let found = 0;
    l2.dots.forEach(d => {{
      if (d.sigunguCode === sigunguCode) {{
        found++;
        if (d.lat < minLa) minLa = d.lat;
        if (d.lat > maxLa) maxLa = d.lat;
        if (d.lng < minLn) minLn = d.lng;
        if (d.lng > maxLn) maxLn = d.lng;
      }}
    }});
    if (found < 3) {{
      minLa = sg.lat - 0.08; maxLa = sg.lat + 0.08;
      minLn = sg.lng - 0.10; maxLn = sg.lng + 0.10;
    }}
    const padLa = Math.max(0.025, l2.dLat * 0.9);
    const padLn = Math.max(0.032, l2.dLng * 0.9);
    minLa -= padLa; maxLa += padLa;
    minLn -= padLn; maxLn += padLn;

    const spanLa = maxLa - minLa;
    const spanLn = (maxLn - minLn) * 0.81;
    const targetSteps = 28;
    const dLat = Math.max(0.0025, Math.max(spanLa, spanLn) / targetSteps);
    const dLng = dLat / 0.81;
    const numRows = Math.max(10, Math.ceil((maxLa - minLa) / dLat) + 1);
    const numCols = Math.max(10, Math.ceil((maxLn - minLn) / dLng) + 1);

    const dots = [];
    for (let r = 0; r < numRows; r++) {{
      const lat = Number((minLa + r * dLat).toFixed(5));
      for (let c = 0; c < numCols; c++) {{
        const lng = Number((minLn + c * dLng).toFixed(5));
        if (!isLand(lat, lng)) continue;
        if (assignSido(lat, lng) !== sidoCode) continue;
        if (assignSigungu(sidoCode, lat, lng).code !== sigunguCode) continue;
        const sub = assignSubzone(sigunguCode, sg.lat, sg.lng, lat, lng);
        dots.push({{
          id: "G_" + sigunguCode + "_" + r + "_" + c,
          r, c, lat, lng,
          sidoCode, sidoName: sido.name, sidoShort: sido.short,
          sigunguCode, sigunguName: sg.name,
          subzoneName: sub,
          groupKey: sub,
          groupLabel: sg.name + " · " + sub
        }});
      }}
    }}
    const dotMap = new Map(dots.map(d => [d.id, d]));
    const rcMap = new Map(dots.map(d => [d.r + "," + d.c, d]));
    const grid = {{
      level: "sigungu",
      sidoCode, sigunguCode,
      numRows, numCols,
      latMin: minLa, lngMin: minLn, dLat, dLng,
      dots, dotMap, rcMap,
      borders: computeBorders(dots, d => d.subzoneName)
    }};
    _l3Cache.set(key, grid);
    return grid;
  }}

  function snapPointToGrid(grid, lat, lng) {{
    if (!grid) return null;
    const la = Number(lat), ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
    const r0 = Math.round((la - grid.latMin) / grid.dLat);
    const c0 = Math.round((ln - grid.lngMin) / grid.dLng);
    const direct = grid.rcMap.get(r0 + "," + c0);
    if (direct) return direct.id;
    let best = null, bestD = Infinity;
    for (let dr = -2; dr <= 2; dr++) {{
      for (let dc = -2; dc <= 2; dc++) {{
        const cand = grid.rcMap.get((r0 + dr) + "," + (c0 + dc));
        if (!cand) continue;
        const d = (la - cand.lat) * (la - cand.lat) + (ln - cand.lng) * (ln - cand.lng);
        if (d < bestD) {{ bestD = d; best = cand; }}
      }}
    }}
    return best ? best.id : null;
  }}

  function snapToLevelCell(level, lat, lng, sidoCode, sigunguCode) {{
    if (level === "nation") return snapPointToGrid(getLevel1Grid(), lat, lng);
    if (level === "sido") return snapPointToGrid(getLevel2Grid(sidoCode), lat, lng);
    return snapPointToGrid(getLevel3Grid(sidoCode, sigunguCode), lat, lng);
  }}

  // 10-step visit intensity scale
  function hitsToLevel10(count) {{
    const n = Number(count) || 0;
    if (n <= 0) return 0;
    if (n === 1) return 1;
    if (n === 2) return 2;
    if (n <= 4) return 3;
    if (n <= 7) return 4;
    if (n <= 12) return 5;
    if (n <= 20) return 6;
    if (n <= 35) return 7;
    if (n <= 60) return 8;
    if (n <= 100) return 9;
    return 10;
  }}

  // Legacy KR_r_c compatibility (previous 4,124-dot grid used in public_footprint_dots & archives)
  const LEGACY = {{ latMin: 33.05, lngMin: 124.55, dLat: 0.0445, dLng: 0.0555 }};
  function legacyCellIdToCoord(cellId) {{
    const m = /^KR_(\\d+)_(\\d+)$/.exec(String(cellId || ""));
    if (!m) return null;
    const r = Number(m[1]), c = Number(m[2]);
    return {{
      r, c,
      lat: Number((LEGACY.latMin + r * LEGACY.dLat).toFixed(5)),
      lng: Number((LEGACY.lngMin + c * LEGACY.dLng).toFixed(5))
    }};
  }}

  function cellIdToCoord(cellId) {{
    const s = String(cellId || "");
    if (s.startsWith("KR_")) return legacyCellIdToCoord(s);
    const l1 = getLevel1Grid();
    if (l1.dotMap.has(s)) return l1.dotMap.get(s);
    const nm = /^N_(\\d+)_(\\d+)$/.exec(s);
    if (nm) {{
      const r = Number(nm[1]), c = Number(nm[2]);
      return {{ r, c, lat: DATA.latMin + r * DATA.dLatL1, lng: DATA.lngMin + c * DATA.dLngL1 }};
    }}
    return null;
  }}

  function snapToLandCell(lat, lng) {{
    const la = Number(lat), ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
    if (!isLand(la, ln)) {{
      // Slight coastal tolerance
      const hits = [[0.03,0],[-0.03,0],[0,0.04],[0,-0.04]];
      if (!hits.some(([dl, dn]) => isLand(la + dl, ln + dn))) return null;
    }}
    return snapPointToGrid(getLevel1Grid(), la, ln);
  }}

  function getRegionLabel(lat, lng) {{
    const reg = coordToRegion(lat, lng);
    return reg ? (reg.sidoShort + " · " + reg.sigunguName) : "대한민국";
  }}

  const _l1 = getLevel1Grid();

  root.KOREA_DOT_GRID = {{
    sidos: DATA.sidos,
    sigungus: DATA.sigungus,
    sidoMap: SIDO_MAP,
    sigunguMap: SIGUNGU_MAP,
    // Level 1 default aliases for existing helpers (e.g. mini-map)
    numRows: _l1.numRows,
    numCols: _l1.numCols,
    dots: _l1.dots,
    landSet: new Set(_l1.dots.map(d => d.id)),
    totalDots: _l1.dots.length,
    getLevel1Grid,
    getLevel2Grid,
    getLevel3Grid,
    coordToRegion,
    snapToLevelCell,
    snapPointToGrid,
    snapToLandCell,
    cellIdToCoord,
    legacyCellIdToCoord,
    getRegionLabel,
    hitsToLevel10
  }};
}})(typeof window !== "undefined" ? window : globalThis);
"""
    out_path.write_text(js_code, encoding="utf-8")
    print(f"WROTE {out_path} ({out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
