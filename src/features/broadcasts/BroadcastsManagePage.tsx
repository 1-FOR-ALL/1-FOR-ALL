import { Inbox } from 'lucide-react'
import { useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { StatusTag } from '../../components/ui/StatusTag'
import { BroadcastRow } from './BroadcastBar'
import { useBroadcastTabs } from './broadcastTabsContext'
import { useBroadcasts } from './broadcastsContext'
import { broadcastCreatorName, formatDateTime } from './format'
import { LoadStatus } from './LoadStatus'
import { PageHeader, SectionTitle } from './PageHeader'
import { getBroadcastStatus } from './status'
import { MAX_ACTIVE_BROADCASTS, statusLabels, type Broadcast } from './types'

const DESCRIPTION = '最多同時 3 則廣播；已滿 3 則時，發布新廣播需選一則取代。使用者端依開始時間排序，可收合／展開'

function shorten(message: string, max = 12): string {
  const chars = [...message]
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : message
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

/** 廣播管理頁（畫板 1、1a、4-1、4-1a） */
export function BroadcastsManagePage() {
  const { activeBroadcasts, now, endBroadcast, loadState, reload } = useBroadcasts()
  const { openTab } = useBroadcastTabs()
  const [ending, setEnding] = useState<Broadcast | null>(null)
  /** 結束後的結果視窗：done 為這次結束成功；already 為確認時廣播已下線 */
  const [ended, setEnded] = useState<'done' | 'already' | null>(null)
  /** 無法結束（連不上後端、沒有權限等）時顯示的原因；廣播維持原狀 */
  const [endFailure, setEndFailure] = useState<{ message: string; uncertain: boolean } | null>(null)
  /** 結束請求已經送出、結果還沒回來的廣播：後端慢時避免以為沒按到而再送一次，看到互相矛盾的兩個結果 */
  const [endingIds, setEndingIds] = useState<ReadonlySet<Broadcast['id']>>(new Set())
  const inFlight = useRef(new Set<Broadcast['id']>())

  const confirmEnd = async (target: Broadcast) => {
    // 先關閉確認視窗，避免寫入完成前連按兩次
    setEnding(null)
    if (inFlight.current.has(target.id)) return
    inFlight.current.add(target.id)
    setEndingIds(new Set(inFlight.current))
    try {
      const result = await endBroadcast(target.id)
      if (result.ok) setEnded('done')
      else if (result.reason === 'failed') setEndFailure({ message: result.message, uncertain: result.uncertain === true })
      else setEnded('already')
    } finally {
      // 沒有完成時解除，讓使用者可以再試一次；成功時這則廣播會從清單消失
      inFlight.current.delete(target.id)
      setEndingIds(new Set(inFlight.current))
    }
  }

  const historyButton = (
    <Button variant="secondary" onClick={() => openTab('history')}>
      歷史廣播 →
    </Button>
  )

  if (loadState.manage !== 'ready') {
    return (
      <section className="flex flex-col gap-6 px-8 py-8">
        <PageHeader title="廣播管理" description={DESCRIPTION} />
        <LoadStatus state={loadState.manage} onRetry={() => reload('manage')} />
      </section>
    )
  }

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
                  onEnd={() => setEnding(broadcast)}
                />
              ))}
            </div>
          </div>
        </>
      )}

      {ending && (
        <Dialog
          title="結束這則廣播？"
          onClose={() => setEnding(null)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setEnding(null)}>
                取消
              </Button>
              <Button variant="danger" onClick={() => confirmEnd(ending)}>
                確認結束
              </Button>
            </>
          }
        >
          <p className="text-[15px] leading-6">「{shorten(ending.message)}」會從全站廣播列移除，並移到歷史廣播，其餘廣播照順序遞補。</p>
        </Dialog>
      )}

      {ended === 'done' && (
        <Dialog title="✓ 廣播已結束" onClose={() => setEnded(null)} actions={<Button onClick={() => setEnded(null)}>確定</Button>}>
          <p className="text-[15px] leading-6">已移到歷史廣播（下線原因：提前結束）</p>
        </Dialog>
      )}

      {ended === 'already' && (
        <Dialog title="這則廣播已經下線" onClose={() => setEnded(null)} actions={<Button onClick={() => setEnded(null)}>確定</Button>}>
          <p className="text-[15px] leading-6">這則廣播在你確認之前已經下線，原本的下線時間與原因不變，可以到歷史廣播查看。</p>
        </Dialog>
      )}

      {endFailure && (
        <Dialog
          title="無法結束廣播"
          onClose={() => setEndFailure(null)}
          actions={<Button onClick={() => setEndFailure(null)}>確定</Button>}
        >
          {/* 無法確認有沒有完成時（連線中斷、逾時），訊息已經說明要先查看清單，不能說「沒有變動」 */}
          <p className="text-[15px] leading-6">
            {endFailure.message}。{!endFailure.uncertain && '這則廣播沒有變動，可以再試一次。'}
          </p>
        </Dialog>
      )}
    </section>
  )
}
