import { Inbox } from 'lucide-react'
import { useState } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { StatusTag } from '../../components/ui/StatusTag'
import { BroadcastRow } from './BroadcastBar'
import { useBroadcastTabs } from './broadcastTabsContext'
import { useBroadcasts, type EndOutcome } from './broadcastsContext'
import { broadcastCreatorName, formatDateTime } from './format'
import { LoadStatus } from './LoadStatus'
import { PageHeader, SectionTitle } from './PageHeader'
import { getBroadcastStatus } from './status'
import { MAX_ACTIVE_BROADCASTS, statusLabels, type Broadcast } from './types'

const DESCRIPTION = '最多同時 3 則廣播；已滿 3 則時，發布新廣播需選一則取代。使用者端依開始時間排序，可收合／展開'

/** 視窗裡最多列出廣播文字的前幾個字 */
const NAME_MAX = 50

/**
 * 確認與結果視窗用來指出是哪一則廣播：完整的文字（最多 NAME_MAX 個字）加上 ID。
 * 幾則廣播的開頭、甚至整段文字相同時，靠後半段與 ID 才分得出來；長字串允許換行
 */
function BroadcastName({ broadcast }: { broadcast: Pick<Broadcast, 'id' | 'message'> }) {
  const chars = [...broadcast.message.trim()]
  const text = chars.length > NAME_MAX ? `${chars.slice(0, NAME_MAX).join('')}…` : chars.join('')
  return (
    <span className="wrap-anywhere">
      {text && `「${text}」`}（ID {broadcast.id}）
    </span>
  )
}

function InfoItem({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-5">
      <dt className="w-[52px] shrink-0 text-[13px] leading-5 whitespace-nowrap text-ink-2">{label}</dt>
      <dd className={`truncate text-ink ${mono ? 'font-mono text-[13px] leading-5 font-medium' : 'text-[15px] leading-6'}`}>{value}</dd>
    </div>
  )
}

function BroadcastCard({
  broadcast,
  order,
  now,
  ending,
  onEdit,
  onEnd,
}: {
  broadcast: Broadcast
  order: number
  now: Date
  /** 這一則的結束請求已經送出、結果還沒回來：不能再按「結束廣播」 */
  ending: boolean
  onEdit: () => void
  onEnd: () => void
}) {
  const status = getBroadcastStatus(broadcast, now)
  return (
    <article className="flex flex-col gap-4 rounded-lg border border-line bg-white p-6" aria-label={`廣播 #${order}`}>
      <BroadcastRow broadcast={broadcast} previewClose />
      <div className="flex items-center gap-2">
        <span className="w-6 font-mono text-[13px] font-medium text-ink">#{order}</span>
        <StatusTag type={status === 'live' ? '已完成' : '等待他人'}>{statusLabels[status]}</StatusTag>
        <StatusTag type="範圍">全公司</StatusTag>
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" onClick={onEdit}>
            編輯
          </Button>
          <Button variant="danger" disabled={ending} onClick={onEnd}>
            結束廣播
          </Button>
        </div>
      </div>
      <dl className="grid grid-cols-3 gap-x-6 gap-y-2">
        <InfoItem label="開始時間" value={formatDateTime(broadcast.start_at)} mono />
        <InfoItem label="結束時間" value={formatDateTime(broadcast.end_at)} mono />
        <InfoItem label="建立者" value={broadcastCreatorName(broadcast)} />
        <InfoItem label="按鈕文字" value={broadcast.button_text ?? '—'} />
        <div className="col-span-2">
          <InfoItem label="跳轉連結" value={broadcast.link_url ?? '—'} />
        </div>
      </dl>
    </article>
  )
}

/** 一則廣播提前結束的結果，連同送出時記下的 id 與內容 */
type EndResult = Pick<Broadcast, 'id' | 'message'> & { outcome: EndOutcome }

/** 結束後的結果視窗：這次結束成功、確認時已經下線、或無法結束（連不上後端、沒有權限等，廣播維持原狀） */
function EndResultDialog({ result, onClose }: { result: EndResult; onClose: () => void }) {
  const { outcome } = result
  const title = outcome.ok ? '✓ 廣播已結束' : outcome.reason === 'failed' ? '無法結束廣播' : '這則廣播已經下線'
  return (
    <Dialog title={title} onClose={onClose} actions={<Button onClick={onClose}>確定</Button>}>
      <p className="text-[15px] leading-6">
        廣播：
        <BroadcastName broadcast={result} />
      </p>
      <p className="text-[15px] leading-6">
        {outcome.ok
          ? '已移到歷史廣播（下線原因：提前結束）'
          : outcome.reason === 'failed'
            ? // 無法確認有沒有完成時（連線中斷、逾時），訊息已經說明要先查看清單，不能說「沒有變動」
              `${outcome.message}。${outcome.uncertain ? '' : '這則廣播沒有變動，可以再試一次。'}`
            : '這則廣播在你確認之前已經下線，原本的下線時間與原因不變，可以到歷史廣播查看。'}
      </p>
    </Dialog>
  )
}

/** 廣播管理頁（畫板 1、1a、4-1、4-1a） */
export function BroadcastsManagePage() {
  const { loadState, reload } = useBroadcasts()
  const userId = useCurrentUser().currentUser.id
  if (loadState.manage !== 'ready') {
    return (
      <section className="flex flex-col gap-6 px-8 py-8">
        <PageHeader title="廣播管理" description={DESCRIPTION} />
        <LoadStatus state={loadState.manage} onRetry={() => reload('manage')} />
      </section>
    )
  }
  // 清單讀得到時才掛載。被後端拒絕（403）或登入者換人時整個卸載：開著的確認視窗、還沒看的結果都跟著消失，
  // 之前送出的請求之後才回來，也無法把結果放進重新建立的畫面。一般斷線時清單維持 ready，畫面與視窗都保留
  return <ManageList key={userId} />
}

/** 讀到管理清單之後的畫面：清單、結束廣播的確認視窗與結果視窗 */
function ManageList() {
  const { activeBroadcasts, now, endBroadcast, endingIds } = useBroadcasts()
  const { openTab } = useBroadcastTabs()
  /** 正在確認要結束的廣播 id。只記 id：視窗的內容用清單上最新的那一筆，那一則從清單消失時視窗跟著關閉 */
  const [endingId, setEndingId] = useState<Broadcast['id'] | null>(null)
  const ending = endingId === null ? undefined : activeBroadcasts.find((item) => item.id === endingId)
  /**
   * 還沒看過的結束結果，先回來的在前。不同廣播可以同時結束，結果可能在同一輪或前一個視窗還開著時回來，
   * 所以用佇列一筆一筆顯示，不讓後到的蓋掉先到的
   */
  const [results, setResults] = useState<EndResult[]>([])
  const dismissResult = () => setResults((prev) => prev.slice(1))
  // 正在確認另一則廣播時先不顯示結果，等確認視窗關掉，兩個對話框才不會疊在一起
  const result = ending ? undefined : results[0]

  const confirmEnd = async (target: Broadcast) => {
    // 先關閉確認視窗，避免寫入完成前連按兩次
    setEndingId(null)
    // 送出前再核對一次：這則廣播還在目前的清單上（已經不在就不送，不對看不到的廣播送出請求），
    // 而且它的結束請求不是還沒回來（資料層記著，離開這一頁再回來也算）
    if (!activeBroadcasts.some((item) => item.id === target.id) || endingIds.has(target.id)) return
    const outcome = await endBroadcast(target.id)
    // 送出時就記下是哪一則：清單更新後卡片會消失，結果視窗要靠它說明。用函式更新，同一輪回來的兩個結果都留得住
    setResults((prev) => [...prev, { id: target.id, message: target.message, outcome }])
  }

  const historyButton = (
    <Button variant="secondary" onClick={() => openTab('history')}>
      歷史廣播 →
    </Button>
  )

  return (
    <section className="flex flex-col gap-6 px-8 py-8">
      {activeBroadcasts.length === 0 ? (
        <>
          <PageHeader title="廣播管理" description={DESCRIPTION} actions={historyButton} />
          <div className="mx-auto mt-16 flex w-[560px] flex-col items-center gap-2 py-8 text-center">
            <span className="mb-1 flex size-14 items-center justify-center rounded-full bg-paper-soft">
              <Inbox className="size-6 text-ink-3" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <p className="text-[16px] leading-6 font-bold text-ink">目前沒有廣播</p>
            <p className="text-[13px] leading-5 text-ink-2">廣播會固定顯示在全站最上方，適合放有時效的連結，例如尾牙報名、員工旅遊登記</p>
            <Button className="mt-1" onClick={() => openTab('new')}>
              ＋ 建立廣播
            </Button>
          </div>
        </>
      ) : (
        <>
          <PageHeader
            title="廣播管理"
            description={DESCRIPTION}
            actions={
              <>
                {historyButton}
                <Button onClick={() => openTab('new')}>＋ 建立廣播</Button>
              </>
            }
          />
          <div className="flex flex-col gap-4">
            <SectionTitle>
              目前廣播（{activeBroadcasts.length}/{MAX_ACTIVE_BROADCASTS}）
            </SectionTitle>
            <div className="flex flex-col gap-6">
              {activeBroadcasts.map((broadcast, index) => (
                <BroadcastCard
                  key={broadcast.id}
                  broadcast={broadcast}
                  order={index + 1}
                  now={now}
                  ending={endingIds.has(broadcast.id)}
                  onEdit={() => openTab(`edit:${broadcast.id}`)}
                  onEnd={() => setEndingId(broadcast.id)}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {ending && (
        <Dialog
          title="結束這則廣播？"
          onClose={() => setEndingId(null)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setEndingId(null)}>
                取消
              </Button>
              <Button variant="danger" onClick={() => confirmEnd(ending)}>
                確認結束
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6">
            <BroadcastName broadcast={ending} />
            會從全站廣播列移除，並移到歷史廣播，其餘廣播照順序遞補。
          </p>
        </Dialog>
      )}

      {result && <EndResultDialog key={result.id} result={result} onClose={dismissResult} />}
    </section>
  )
}
