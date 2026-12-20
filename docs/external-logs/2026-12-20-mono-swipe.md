# [2026-12-20] mono-swipe — iOS 스와이프 사진 정리 앱 MVP 개발 기록

- **대상 날짜:** 2026-12-20 (심야 작업 포함, 2026-12-21 새벽 완료)
- **프로젝트 경로:** `C:\dev\mono-swipe` (별도 앱 저장소: `busychronicler7800/mono-swipe`)
- **개발/테스트 환경:** Windows 11 (PowerShell 5.1) -> iPhone 실기기 (Expo Go, 완전 로컬)
- **기술 스택:** React Native, Expo SDK 58 (TypeScript), `expo-router`, `expo-media-library/legacy`, `expo-file-system`(+`/legacy`), `expo-image`, `expo-haptics`, `expo-sqlite`, `react-native-gesture-handler`, `react-native-reanimated`, `react-native-worklets`, `zustand`

## 1. 구현 완료 기능 (MVP)
- **미니멀 다크 모노크롬 UI:** 순수 블랙(`#000000`), 헤어라인 보더, 고정폭(`tabular-nums`) 진행률·용량·통계 표기
- **스마트 세션 필터 & 중복 방지:** 최근 미분류·스크린샷·동영상·오래된 순·월별(`YYYY.MM`) 묶음, SQLite `reviewed_assets` 테이블로 Keep/Save 항목 재노출 방지
- **일괄 삭제(Batch Delete) & 대기열 검토:** 스와이프 중에는 임시 대기열에만 적재 후 `/review` 모달에서 3열 그리드 검토·복구 및 iOS 네이티브 삭제 팝업 1회 호출
- **임시저장 및 이어하기:** 삭제 대기열이 남은 상태로 뒤로가기 시 확인 창 제공, SQLite `session_drafts` 영구 저장 및 홈 화면 `임시 N` 배지·이어하기 팝업 연동
- **누적 통계 & 설정:** 확보 용량/삭제/유지 건수 SQLite 저장, 위로 스와이프 앨범 저장 ON/OFF 및 대상 앨범명 설정, 검토 기록 초기화

## 2. 트러블슈팅 및 최적화
- `react@19.3.0` / `react-dom@19.3.1` peer 충돌을 `--legacy-peer-deps`로 해결해 `zustand` 설치 완료
- Expo Go 계정 불일치(`busychronicler7800`) 및 Reanimated v4 분리 패키지(`react-native-worklets`) 누락 해결
- Expo SDK 58 API 변경 대응: `expo-media-library` -> `expo-media-library/legacy` 경로 전환
- `StyleSheet.absoluteFillObject` + `GestureDetector` 레이아웃 밀림과 `scheduleOnRN` 워크렛 충돌 수정(명시적 절대 좌표 레이어 + `runOnJS(true)`)
- 빠른 연속 스와이프 렌더링/입력 씹힘 개선: `cachePolicy="memory"`, 18장 선행 prefetch, 5장 사전 디코딩, 단일 상시 `GestureDetector`, 상태 구독 분리(`TrashButton`/`MetaLine`/`React.memo`), 용량 조회 120ms 디바운스
- 손가락 놓을 때 '턱' 끊기는 퇴장 어색함 수정: 언마운트 없는 동일 `DeckCard` 인스턴스 유지(`depth < 0`) + 손가락 속도(`vx`, `vy`) 연동 무반동 스프링(`overshootClamping: true`)
- 휴지통 `0.0 MB` 미표기 버그 수정: `localUri` 이중 실측(`expo-file-system` + `legacy`) + iCloud 오프로드 추정치 폴백 + `/review` 진입 시 미조회 항목 4장 단위 보충 계산

## 3. 다음 작업 후보
- 최종 패치(속도 연동 스프링 퇴장 + 용량 계산 보정) 실기기 체감 확인
- 동영상 카드 인라인 미리보기/재생, 더블탭 확대(핀치 줌), `mono-swipe` 원격 저장소 연동 및 `auto_report.py` 다중 저장소 커밋 조회 확장