const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY;
const ROOM_KEY = 'adboost_shared_state_v1';

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY) {
  throw new Error('SUPABASE_URL 또는 SUPABASE_SERVICE_KEY가 없습니다.');
}

const headers = {
  apikey: SUPABASE_SERVICE_KEY,
  Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
  'Content-Type': 'application/json'
};

function formatKstTimestamp(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  return kst.toISOString().replace('T', ' ').slice(0, 16);
}

// 실제 운영 환경에서는 네이버 차단/구조 변경에 대비해 검증된 조회 API 또는 프록시 엔드포인트를 연결하세요.
async function fetchPlaceRank(slot) {
  const query = (slot.keyword || slot.inflowKeyword || '').trim();
  const placeId = String(slot.refNo || '').trim();
  if (!query || !placeId) return null;
  return null;
}

async function main() {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/kv_store?select=payload&key=eq.${encodeURIComponent(ROOM_KEY)}`,
    { headers, cache: 'no-store' }
  );
  if (!res.ok) throw new Error(`kv_store 조회 실패: ${res.status}`);

  const rows = await res.json();
  const payload = rows?.[0]?.payload;
  if (!payload || !Array.isArray(payload.slots)) {
    throw new Error('adboost_shared_state_v1 payload 또는 slots 배열이 없습니다.');
  }

  const stamp = formatKstTimestamp();
  let updatedCount = 0;

  for (const slot of payload.slots) {
    if (slot.workspace !== 'place') continue;
    const nextRank = await fetchPlaceRank(slot);
    if (typeof nextRank === 'number' && Number.isFinite(nextRank) && nextRank > 0) {
      if (typeof slot.rank === 'number' && Number.isFinite(slot.rank)) {
        slot.prevRank = slot.rank;
      }
      slot.rank = nextRank;
      slot.rankUpdatedAt = stamp;
      updatedCount++;
    }
  }

  payload.updatedAt = Date.now();

  const saveRes = await fetch(`${SUPABASE_URL}/rest/v1/kv_store?on_conflict=key`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({
      key: ROOM_KEY,
      payload,
      updated_at: new Date().toISOString()
    })
  });
  if (!saveRes.ok) throw new Error(`kv_store 저장 실패: ${saveRes.status}`);

  console.log(`완료: 플레이스 ${updatedCount}개 슬롯 순위 갱신 (${stamp} KST)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
