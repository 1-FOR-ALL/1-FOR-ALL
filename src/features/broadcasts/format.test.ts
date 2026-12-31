import { describe, expect, it } from 'vitest'
import { broadcastCreatorName, creatorName } from './format'
import { filterHistory } from './history'
import { broadcast } from './test/mountBroadcasts'

const NOW = new Date('2026-12-26T10:00:00+08:00')

describe('廣播的建立者姓名', () => {
  // spectra-scenario: broadcast-api / 顯示後端的員工姓名
  it('後端回傳 created_by_name 時顯示它，即使 created_by 剛好對得到 mock 使用者', () => {
    expect(broadcastCreatorName({ created_by: 21, created_by_name: '林雅婷' })).toBe('林雅婷')
    expect(broadcastCreatorName({ created_by: 1, created_by_name: '林雅婷' })).toBe('林雅婷')
  })

  it('沒有 created_by_name（示範模式）時查 mock 使用者；找不到顯示「未知使用者」', () => {
    expect(broadcastCreatorName({ created_by: 1 })).toBe('張雅婷')
    expect(broadcastCreatorName({ created_by: 999 })).toBe('未知使用者')
    expect(creatorName(8)).toBe('陳志豪')
  })

  it('示範模式的歷史搜尋照舊比對 mock 使用者姓名', () => {
    const list = [
      broadcast('a', NOW, { created_by: 8, created_by_name: undefined, message: '停電通知' }),
      broadcast('b', NOW, { created_by: 1, created_by_name: undefined, message: '尾牙報名' }),
    ]
    expect(filterHistory(list, '志豪').map((item) => item.id)).toEqual(['a'])
    expect(filterHistory(list, '尾牙').map((item) => item.id)).toEqual(['b'])
  })
})
