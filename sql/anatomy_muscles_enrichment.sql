-- Safe idempotent enrichment: expands public.anatomy_muscles from 26 core muscles to 62 major muscles
-- matching exact node names in anatomy.glb. Zero destructive statements (no DROP/TRUNCATE/DELETE).

INSERT INTO public.anatomy_muscles (
  mesh_key, mesh_aliases, region, name_ko, other_names, name_en, name_latin,
  origin, insertion, nerve, action, clinical_notes
) VALUES
-- ==================== UPPER LIMB (상지) ====================
('brachialis', ARRAY['Brachialis','Brachialis_L','Brachialis_R'], 'UPPER_LIMB', '상완근', '위팔근', 'Brachialis', 'M. brachialis',
 '상완골 전면 원위 1/2 및 내·외측 근육간막', '척골 조면(Ulnar tuberosity) 및 구상돌기(Coronoid process)', '근피신경 (Musculocutaneous n., C5–C6) · 외측 일부 요골신경 (C7)',
 '전완의 회내/회외 위치와 무관한 순수 주관절 굴곡(Elbow flexion) 주동근',
 '• 상완이두근 아래에 위치하는 가장 강력한 주관절 굴곡근.\n• 전완 회내(Pronation) 상태의 굴곡 시 이두근 효율이 낮아져 상완근 기여도가 최대가 됨.'),

('coracobrachialis', ARRAY['Corabrachialis','Coracobrachialis','Coracobrachialis_L','Coracobrachialis_R'], 'UPPER_LIMB', '오훼완근', '부리위팔근', 'Coracobrachialis', 'M. coracobrachialis',
 '견갑골 오훼돌기(Coracoid process) 첨부', '상완골 내측면 중간 1/3', '근피신경 (Musculocutaneous n., C5–C7)',
 '견관절 굴곡(Flexion) 및 내전(Adduction), 상완골두 안정화',
 '• 근피신경이 근복을 관통하므로 과긴장 시 상완 전외측 감각 이상 및 이두근 약화 가능.\n• 소흉근·상완이두근 단두와 함께 오훼돌기 부착 3총사를 이룸.'),

('anconeus', ARRAY['Anconeus','Anconeus_L','Anconeus_R'], 'UPPER_LIMB', '주근', '팔꿈치근', 'Anconeus', 'M. anconeus',
 '상완골 외측상과(Lateral epicondyle) 후면', '척골 주두(Olecranon) 외측면 및 척골 근위 후면', '요골신경 (Radial n., C7–C8)',
 '주관절 신전 보조, 전완 회내 시 척골 외전, 관절낭 긴장 유지',
 '• 주관절 신전 말기 관절낭이 주두와에 끼이는(Pinching) 현상을 방지.\n• 외측상과염(테니스 엘보) 시 압통이 동반되기 쉬움.'),

('pronator_teres', ARRAY['Pronator_Teres','Pronator_Teres_L','Pronator_Teres_R'], 'UPPER_LIMB', '원회내근', '원엎침근', 'Pronator Teres', 'M. pronator teres',
 '• 상완두: 상완골 내측상과(Medial epicondyle)\n• 척골두: 척골 구상돌기(Coronoid process)', '요골 외측면 중간 1/3 (회내근조면)', '정중신경 (Median n., C6–C7)',
 '전완 회내(Pronation) 및 주관절 약한 굴곡',
 '• 상완두와 척골두 사이로 정중신경이 지나가므로 비후/긴장 시 원회내근 증후군(Pronator teres syndrome) 유발.\n• 골프 엘보(내측상과염) 감별 및 스트레칭 핵심 부위.'),

('supinator', ARRAY['Supinator','Supinator_L','Supinator_R'], 'UPPER_LIMB', '회외근', '뒤침근', 'Supinator', 'M. supinator',
 '상완골 외측상과, 요골측부인대, 윤상인대, 척골 회외근능선', '요골 근위 1/3 전면·외측·후면', '후골간신경 (PIN, 요골신경 심지, C6–C7)',
 '전완 회외(Supination) — 주관절 신전 시 또는 저부하 시 주동근',
 '• 프뢰제 아케이드(Arcade of Frohse)에서 후골간신경이 포착되면 요골터널증후군/손가락 신전 약화 발생.\n• 외측상과염과 감별: 저항성 회외 검사 및 상완골 외측상과 4cm 원위 압통 확인.'),

('flexor_carpi_radialis', ARRAY['Flexor_Carpi_Radialis','FCR'], 'UPPER_LIMB', '요측수근굴근', '노쪽손목굽힘근', 'Flexor Carpi Radialis', 'M. flexor carpi radialis',
 '상완골 내측상과(공통굴곡건)', '제2·3중수골 기저부 장측면', '정중신경 (Median n., C6–C7)',
 '수근관절 굴곡(Wrist flexion) 및 요측편위(Radial deviation)',
 '• 요골동맥 촉지 시 해부학적 이정표(힘줄 바로 외측이 요골동맥 박동 부위).\n• 내측상과염 및 수근관증후군 보조 평가 시 촉지.'),

('flexor_carpi_ulnaris', ARRAY['Flexor_Carpi_Ulnaris','FCU'], 'UPPER_LIMB', '척측수근굴근', '자쪽손목굽힘근', 'Flexor Carpi Ulnaris', 'M. flexor carpi ulnaris',
 '• 상완두: 내측상과(공통굴곡건)\n• 척골두: 주두 및 척골 후연 근위 2/3', '두상골(Pisiform), 유구골구, 제5중수골 기저부', '척골신경 (Ulnar n., C7–T1)',
 '수근관절 굴곡 및 척측편위(Ulnar deviation)',
 '• 상완두·척골두 사이의 주관터널(Cubital tunnel)로 척골신경이 지나가므로 압박 시 제4·5지 저림 유발.\n• 두상골은 척측수근굴근 건 내 종자골.'),

('palmaris_longus', ARRAY['Palmaris_Longus'], 'UPPER_LIMB', '장장근', '긴손바닥근', 'Palmaris Longus', 'M. palmaris longus',
 '상완골 내측상과(공통굴곡건)', '수장건막(Palmar aponeurosis) 및 굴근지대', '정중신경 (Median n., C7–C8)',
 '수근관절 약한 굴곡 및 수장건막 긴장 유지',
 '• 인구의 약 10~15%에서 선천적으로 결손되어 있으며 건 이식술(Tendon graft) 공여건으로 자주 사용.\n• 엄지와 새끼손가락 맞댐 시 전완 정중앙에 도드라지며 바로 외측 심부에 정중신경 주행.'),

('flexor_digitorum_superficialis', ARRAY['Flexor_Digitorum_Superficialis','FDS'], 'UPPER_LIMB', '천지굴근', '얕은손가락굽힘근', 'Flexor Digitorum Superficialis', 'M. flexor digitorum superficialis',
 '상완골 내측상과, 척골 구상돌기, 요골 전면 사선', '제2~5지 중절골(Middle phalanx) 양측 연', '정중신경 (Median n., C7–T1)',
 '제2~5지 근위지절간관절(PIP) 굴곡, 중수지절관절(MCP)·수근관절 굴곡 보조',
 '• 인접 손가락을 신전 고정한 상태에서 특정 손가락 PIP 굴곡을 검사해 FDP와 분리 평가.\n• 수근관증후군에서 건활막 비후의 주요 원인.'),

('flexor_digitorum_profundus', ARRAY['Flexor_Digitorum_Profundus','FDP'], 'UPPER_LIMB', '심지굴근', '깊은손가락굽힘근', 'Flexor Digitorum Profundus', 'M. flexor digitorum profundus',
 '척골 전면·내측면 근위 3/4 및 골간막', '제2~5지 원위지절골(Distal phalanx) 기저부 장측', '• 제2·3지: 전골간신경(AIN, 정중신경, C8–T1)\n• 제4·5지: 척골신경 (C8–T1)',
 '제2~5지 원위지절간관절(DIP) 단독 굴곡 및 PIP·MCP·수근관절 굴곡 보조',
 '• OK sign 검사 실패 시 전골간신경(AIN) 포착 의심(장무지굴근 + 제2지 FDP 약화).\n• 저지 핑거(Jersey finger)는 흔히 제4지 FDP 견열 골절.'),

('extensor_carpi_radialis_longus', ARRAY['Extensor_Carpi_Radialis_Longus','ECRL'], 'UPPER_LIMB', '장요측수근신근', '긴노쪽손목폄근', 'Extensor Carpi Radialis Longus', 'M. extensor carpi radialis longus',
 '상완골 외측 과상능선(Lateral supracondylar ridge) 하부 1/3', '제2중수골 기저부 배측', '요골신경 (Radial n., C6–C7)',
 '수근관절 신전(Wrist extension) 및 요측편위(Radial deviation) — 주먹 쥘 때 손목 안정화',
 '• C6 신경근(수근관절 신전) 핵심 지표근.\n• 외측상과염(테니스 엘보) 시 ECRB와 함께 신장성 부하 치료 대상.'),

('extensor_carpi_radialis_brevis', ARRAY['Extensor_Carpi_Radialis_Brevis','ECRB'], 'UPPER_LIMB', '단요측수근신근', '짧은노쪽손목폄근', 'Extensor Carpi Radialis Brevis', 'M. extensor carpi radialis brevis',
 '상완골 외측상과(공통신전건)', '제3중수골 기저부 배측', '후골간신경 또는 요골신경 심지 (C7–C8)',
 '수근관절 신전 및 약한 요측편위(강한 파지 시 핵심 안정화)',
 '• 외측상과염(테니스 엘보)의 최다 병변 부위.\n• 평가: Cozen test, Mill test, Maudsley test(제3지 저항 신전).'),

('extensor_carpi_ulnaris', ARRAY['Extensor_Carpi_Ulnaris','ECU'], 'UPPER_LIMB', '척측수근신근', '자쪽손목폄근', 'Extensor Carpi Ulnaris', 'M. extensor carpi ulnaris',
 '상완골 외측상과(공통신전건) 및 척골 후연', '제5중수골 기저부 내측·배측', '후골간신경 (PIN, C7–C8)',
 '수근관절 신전 및 척측편위(Ulnar deviation)',
 '• 라켓 스포츠·골프에서 척측 손목 통증 및 ECU 건 아탈구의 흔한 원인.\n• 평가: ECU synergy test.'),

('extensor_digitorum', ARRAY['Extensor_Digitorum','ED'], 'UPPER_LIMB', '총지신근', '손가락폄근', 'Extensor Digitorum', 'M. extensor digitorum',
 '상완골 외측상과(공통신전건)', '제2~5지 신전건막(Extensor expansion) → 중절골·원위지골 배측', '후골간신경 (PIN, C7–C8)',
 '제2~5지 MCP 관절 신전 주동근, IP 관절·수근관절 신전 보조',
 '• C7 신경근 및 요골신경 손상 시 손가락 하수(Finger drop) 발생.\n• 외측상과염에서 제3지 저항 신전 시 통증 유발 가능.'),

-- ==================== SHOULDER / TRUNK (견관절 · 체간) ====================
('teres_major', ARRAY['Teres_Major','Teres_Major_L','Teres_Major_R'], 'SHOULDER', '대원근', '큰원근', 'Teres Major', 'M. teres major',
 '견갑골 하각(Inferior angle) 후면 및 외측연 하부 1/3', '상완골 소결절능(Crest of lesser tubercle)', '하견갑하신경 (Lower subscapular n., C5–C6)',
 '견관절 내회전(IR), 내전(Adduction), 신전(Extension)',
 '• 광배근과 작용이 거의 같아 "광배근의 작은 조수(Little helper)"로 불림.\n• 단축 시 어깨 굴곡/외회전 제한 및 사변공간(QSS) 압박 유발 가능.'),

('rhomboid_minor', ARRAY['Rhomboideus_Minor','Rhomboid_Minor'], 'TRUNK', '소능형근', '작은마름근', 'Rhomboid Minor', 'M. rhomboideus minor',
 '항인대(Nuchal ligament) 하부 및 C7–T1 극돌기', '견갑극 내측 기저부(Root of scapular spine)', '견갑배신경 (Dorsal scapular n., C5)',
 '견갑골 후인(Retraction), 거상(Elevation), 하방회전(Downward rotation)',
 '• 대능형근 상부에 위치하며 둥근어깨(Round shoulder)에서 신장성 약화되기 쉬움.\n• C5 신경근 병증 및 견갑골 내측 통증 감별 대상.'),

('external_oblique', ARRAY['External_Oblique','External_Oblique_L','External_Oblique_R'], 'TRUNK', '외복사근', '배바깥빗근', 'External Oblique', 'M. obliquus externus abdominis',
 '제5~12 늑골 외측면(전거근과 교차)', '백선(Linea alba), 치골결절, 장골능 전면 1/2', '흉복신경 (T7–T11) 및 늑하신경 (T12)',
 '양측: 체간 굴곡·복압 증가 · 편측: 동측 측굴 및 반대측 체간 회전',
 '• 반대측 내복사근과 전방 사선 슬링(Anterior oblique sling)을 이루어 회전 운동과 골반 안정성 제공.\n• 복직근 이개 및 호흡(강제 호기) 시 Rib flare 교정에 핵심.'),

('serratus_posterior_superior', ARRAY['Serratus_Posterior_Superior'], 'TRUNK', '상후거근', '위뒤톱니근', 'Serratus Posterior Superior', 'M. serratus posterior superior',
 '항인대 하부 및 C7–T3 극돌기', '제2~5 늑골 상연(늑골각 외측)', '제2~5 늑간신경 (T2–T5)',
 '상부 늑골 거상을 통한 흡기(Inspiration) 보조 및 흉곽 고유수용감각',
 '• 능형근 깊은 곳에 위치해 어깨뼈 안쪽 깊숙한 통증(견갑간 통증)과 흉추 경직을 유발할 수 있음.'),

('serratus_posterior_inferior', ARRAY['Serratus_Posterior_Inferior'], 'TRUNK', '하후거근', '아래뒤톱니근', 'Serratus Posterior Inferior', 'M. serratus posterior inferior',
 'T11–L2 극돌기 및 흉요근막', '하부 4개 늑골(9~12번) 하연 외측', '하부 늑간신경 (T9–T11) 및 늑하신경 (T12)',
 '하부 늑골 하강(강제 호기 보조) 및 흡기 시 횡격막 안정화',
 '• 광배근 깊은 곳에서 흉요추 이행부 통증 및 회전 제한과 연관됨.'),

('splenius_capitis', ARRAY['Splenius_Capitis'], 'HEAD_NECK', '두판상근', '머리널판근', 'Splenius Capitis', 'M. splenius capitis',
 '항인대 하부 1/2 및 C7–T3(T4) 극돌기', '측두골 유양돌기 및 후두골 상항선 외측 1/3', '중·하부 경추신경 후지 (C3–C5)',
 '양측: 두경부 신전 · 편측: 동측 측굴 및 동측 회전',
 '• 흉쇄유돌근과 반대 방향으로 회전 짝힘 형성.\n• 컴퓨터 작업/거북목에서 TrP 형성 시 정수리(두정부)로 뻗는 방사통 유발.'),

('splenius_cervicis', ARRAY['Splenius_Cervicis'], 'HEAD_NECK', '경판상근', '목널판근', 'Splenius Cervicis', 'M. splenius cervicis',
 'T3–T6 극돌기', 'C1–C3(C4) 횡돌기 후결절', '중·하부 경추신경 후지 (C5–C7)',
 '양측: 경추 신전 · 편측: 경추 동측 측굴 및 동측 회전',
 '• 목을 돌릴 때 깊숙한 뻣뻣함과 눈 뒤쪽·측두부로 이어지는 긴장성 두통 유발.'),

('semispinalis_capitis', ARRAY['Semispinalis_Capitis_Medial','Semispinalis_Capitis_Lateral'], 'HEAD_NECK', '두반극근', '머리반가시근', 'Semispinalis Capitis', 'M. semispinalis capitis',
 'C7–T6 횡돌기 및 C4–C6 관절돌기', '후두골 상항선과 하항선 사이', '경추신경 후지 (대후두신경 포함, C1–C6)',
 '양측: 두개골·경추 신전(항중력근) · 편측: 반대측 미세 회전 보조',
 '• 대후두신경(Greater occipital n.)이 근복을 관통하므로 과긴장 시 후두신경통 및 편두통 유사 통증 유발.'),

('scalenus_medius', ARRAY['Scalenus_Medius'], 'HEAD_NECK', '중사각근', '중간목갈비근', 'Scalenus Medius', 'M. scalenus medius',
 'C2–C7 횡돌기 후결절', '제1늑골 상면(쇄골하동맥구 후방)', '경추신경 전지 (C3–C8)',
 '경추 동측 측굴(Ipsilateral sidebending) 및 제1늑골 거상(흡기 보조)',
 '• 전사각근과 함께 사각근간 삼각(Interscalene triangle)을 형성해 상완신경총과 쇄골하동맥 통과 → 흉곽출구증후군(TOS) 핵심 감별근.'),

('temporalis', ARRAY['Temporalis'], 'HEAD_NECK', '측두근', '관자근', 'Temporalis', 'M. temporalis',
 '측두와(Temporal fossa) 바닥 및 측두근막', '하악골 근돌기(Coronoid process) 및 하악지 전연', '하악신경 심측두신경 (CN V3)',
 '하악골 거상(입 다물기) 및 하악 후인(Retrusion)',
 '• 이갈이(Bruxism)·턱관절 장애(TMD) 시 대표적인 긴장성 두통 원인 근육.'),

('masseter', ARRAY['Masseter_Superficial','Masseter_Deep'], 'HEAD_NECK', '교근', '깨물근', 'Masseter', 'M. masseter',
 '관골궁(Zygomatic arch) 하연 및 내측면', '하악각(Mandibular angle) 외측면 및 하악지', '하악신경 교근신경 (CN V3)',
 '하악골 강력 거상(저작 시 주동근) 및 전진 보조',
 '• 턱관절 장애(TMD) 평가 시 측두근·외측익돌근과 함께 필수 촉지 대상.'),

-- ==================== LOWER LIMB (하지) ====================
('gluteus_minimus', ARRAY['Gluteus_Minimus'], 'LOWER_LIMB', '소둔근', '작은볼기근', 'Gluteus Minimus', 'M. gluteus minimus',
 '장골 외측면(전둔근선과 하둔근선 사이)', '대퇴골 대전자 전면(Anterior facet)', '상둔신경 (Superior gluteal n., L4–S1)',
 '고관절 외전, 내회전(전부), 한발 서기 골반 안정화',
 '• 압통점(TrP) 활성화 시 엉덩이 외측부터 허벅지·종아리 외측까지 뻗어 좌골신경통으로 오인되기 쉬움("Pseudo-sciatica").'),

('tensor_fasciae_latae', ARRAY['Tensor_Fascia_Lata','Tensor_Fasciae_Latae','Illiotibial_Tract'], 'LOWER_LIMB', '대퇴근막장근', '넙다리근막긴장근 (장경인대 포함)', 'Tensor Fasciae Latae', 'M. tensor fasciae latae',
 '전상장골극(ASIS) 및 장골능 전방 외측순', '장경인대(IT band)를 거쳐 경골 외측과 Gerdy 결절', '상둔신경 (Superior gluteal n., L4–S1)',
 '고관절 굴곡·외전·내회전, 장경인대 긴장을 통한 슬관절 외측 안정화',
 '• 중둔근 약화를 보상하며 과활성화되기 쉬움 → 장경인대 증후군(ITBS) 및 슬개골 외측 편위 유발.\n• 평가: Ober test.'),

('sartorius', ARRAY['Sartorius'], 'LOWER_LIMB', '봉공근', '넙다리빗근', 'Sartorius', 'M. sartorius',
 '전상장골극(ASIS)', '경골 근위 내측면 거위발(Pes anserinus)', '대퇴신경 (Femoral n., L2–L3)',
 '고관절 굴곡·외전·외회전 + 슬관절 굴곡·내회전 (양반다리 자세)',
 '• 인체에서 가장 긴 근육. 박근·반건양근과 함께 거위발(Pes anserinus) 건을 형성해 내측 무릎 통증 감별 대상.'),

('pectineus', ARRAY['Pectineus'], 'LOWER_LIMB', '치골근', '두덩근', 'Pectineus', 'M. pectineus',
 '치골 상지(Superior pubic ramus) 치골선', '대퇴골 소전자~조선 사이 치골근선', '대퇴신경 (Femoral n., L2–L3) · 일부 폐쇄신경',
 '고관절 내전(Adduction) 및 굴곡(Flexion), 내회전 보조',
 '• 대퇴삼각(Femoral triangle) 바닥을 형성하며 서혜부 통증 감별 시 장요근·장내전근과 함께 평가.'),

('adductor_longus', ARRAY['Adductor_Longus','Adductor_Brevis'], 'LOWER_LIMB', '장내전근', '긴모음근', 'Adductor Longus', 'M. adductor longus',
 '치골결합 외하측 치골 전면', '대퇴골 조선(Linea aspera) 중간 1/3 내측순', '폐쇄신경 전지 (Obturator n., L2–L4)',
 '고관절 내전 및 굴곡 보조(신전 시)',
 '• 축구·달리기 방향 전환 시 서혜부 염좌(Groin strain) 최다 발생 근육.\n• 평가: Adductor squeeze test.'),

('adductor_magnus', ARRAY['Adductor_Magnus'], 'LOWER_LIMB', '대내전근', '큰모음근', 'Adductor Magnus', 'M. adductor magnus',
 '• 내전부: 좌골치골지\n• 햄스트링부: 좌골결절(Ischial tuberosity)', '대퇴골 조선·둔근조면 및 내전근결절(Adductor tubercle)', '• 내전부: 폐쇄신경 후지 (L2–L4)\n• 햄스트링부: 경골신경 (L4)',
 '고관절 강력 내전(Adduction) 및 신전(햄스트링부), 내·외회전 보조',
 '• 내전근건열(Adductor hiatus)을 통해 대퇴동·정맥이 슬와부로 이동.\n• 고관절 깊이 굴곡 시 신전 모멘트암이 증가해 스쿼트 바텀 탈출에 크게 기여.'),

('gracilis', ARRAY['Gracilis'], 'LOWER_LIMB', '박근', '두덩정강근', 'Gracilis', 'M. gracilis',
 '치골 하부 및 좌골치골지', '경골 근위 내측면 거위발(Pes anserinus)', '폐쇄신경 전지 (Obturator n., L2–L3)',
 '고관절 내전, 슬관절 굴곡 및 굴곡 시 하퇴 내회전',
 '• 거위발 건염(Pes anserine bursitis) 및 전방십자인대(ACL) 재건술 자가건 이식 공여근.'),

('vastus_lateralis', ARRAY['Vastus_Lateralis'], 'LOWER_LIMB', '외측광근', '가쪽넓은근', 'Vastus Lateralis', 'M. vastus lateralis',
 '대퇴골 전자간선, 대전자 하연, 둔근조면, 조선 외측순', '슬개골 외측연 및 슬개인대 → 경골조면', '대퇴신경 (Femoral n., L2–L4)',
 '슬관절 신전(Knee extension) — 대퇴사두근 중 최대 부피',
 '• 외측 지대(Lateral retinaculum)와 연결되어 과긴장 시 슬개골 외측 편위 및 슬개대퇴통증증후군(PFPS) 악화.'),

('vastus_medialis', ARRAY['Vastus_Medialis'], 'LOWER_LIMB', '내측광근', '안쪽넓은근 (VMO)', 'Vastus Medialis', 'M. vastus medialis',
 '대퇴골 전자간선 내측, 조선 내측순, 내측 근육간막', '슬개골 내측연 및 슬개인대 → 경골조면', '대퇴신경 (Femoral n., L2–L4)',
 '슬관절 신전(특히 말기 15° 안정화) 및 슬개골 내측 활주 조절(VMO)',
 '• 무릎 부종/통증 시 가장 먼저 억제·위축되는 근육(Arthrogenic muscle inhibition).\n• PFPS 및 TKA 재활에서 필수 활성화 타깃.'),

('vastus_intermedius', ARRAY['Vastus_Intermedius'], 'LOWER_LIMB', '중간광근', '중간넓은근', 'Vastus Intermedius', 'M. vastus intermedius',
 '대퇴골 전면 및 외측면 상부 2/3', '슬개골 기저부 → 경골조면', '대퇴신경 (Femoral n., L2–L4)',
 '슬관절 순수 신전(Pure knee extension)',
 '• 대퇴직근 바로 아래 심부에 위치하며 전방 대퇴부 좌상(Dead leg) 시 혈종·골화성 근염 위험 부위.'),

('semitendinosus', ARRAY['Semitendinosus'], 'LOWER_LIMB', '반건양근', '반힘줄근', 'Semitendinosus', 'M. semitendinosus',
 '좌골결절(대퇴이두근 장두와 공통건)', '경골 근위 내측면 거위발(Pes anserinus)', '경골신경 (Tibial n., L5–S2)',
 '슬관절 굴곡, 굴곡 시 하퇴 내회전, 고관절 신전',
 '• 내측 햄스트링 표층 근육으로 거위발을 구성하며 ACL 재건술 시 박근과 함께 가장 많이 쓰이는 자가건.'),

('semimembranosus', ARRAY['Semimembranosus'], 'LOWER_LIMB', '반막양근', '반막근', 'Semimembranosus', 'M. semimembranosus',
 '좌골결절 상외측', '경골 내측과 후내측면(사슬와인대 포함)', '경골신경 (Tibial n., L5–S2)',
 '슬관절 굴곡, 하퇴 내회전, 고관절 신전 및 내측 반월상연골 후각 보호',
 '• 반건양근 깊은 곳에 넓게 위치해 좌골신경통과 유사한 후내측 대퇴/슬와부 통증을 유발할 수 있음.'),

('soleus', ARRAY['Soleus'], 'LOWER_LIMB', '가자미근', '가자미근', 'Soleus', 'M. soleus',
 '비골두·근위 후면, 경골 가자미근선(Soleal line)', '아킬레스건(Calcaneal tendon) → 종골 후면', '경골신경 (Tibial n., S1–S2)',
 '족관절 저측굴곡(무릎 굴곡 시 주동근) 및 기립 시 하퇴 후방 견인(자세 유지)',
 '• 지근(Type I) 비율이 높아 "제2의 심장"(정맥 펌프) 역할.\n• 무릎을 굽혔을 때도 배측굴곡이 제한되면 가자미근 단축(Silfverskiöld test).'),

('fibularis_longus', ARRAY['Fibularis_Longus','Fibularis_Brevis'], 'LOWER_LIMB', '장비골근', '긴종아리근', 'Fibularis Longus', 'M. fibularis longus',
 '비골두 및 비골 외측면 상부 2/3', '내측설상골 및 제1중족골 기저부 족저면', '천비골신경 (Superficial fibular n., L5–S1)',
 '족관절 외번(Eversion) 주동근, 저측굴곡 보조 및 횡·외측 족궁 지지',
 '• 발목 내번 염좌(Lateral ankle sprain) 방지의 핵심 동적 안정근.\n• 족근골 안정화를 위해 후경골근과 족저 등자(Stirrup) 형성.')
ON CONFLICT (mesh_key) DO UPDATE SET
  mesh_aliases = EXCLUDED.mesh_aliases,
  region = EXCLUDED.region,
  name_ko = EXCLUDED.name_ko,
  other_names = EXCLUDED.other_names,
  name_en = EXCLUDED.name_en,
  name_latin = EXCLUDED.name_latin,
  origin = EXCLUDED.origin,
  insertion = EXCLUDED.insertion,
  nerve = EXCLUDED.nerve,
  action = EXCLUDED.action,
  clinical_notes = EXCLUDED.clinical_notes;
