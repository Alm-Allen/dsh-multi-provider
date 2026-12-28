/**
 * 把模型白名单收敛到当前目录的 id 上。
 *
 * 实时目录和用户白名单同一套词汇，直接按它过滤。
 * 非实时目录不一定是同一套词汇：整份白名单都能在当前目录对上时才按它过滤；
 * 有对不上的 id 就按不过滤处理，避免换目录后把整条线路筛到没有模型。
 */
export function convergeModelSelection(
  selected: readonly string[] | null,
  availableIds: readonly string[],
  live: boolean,
): string[] | null {
  if (selected === null) return null
  const uniqueSelected = [...new Set(selected)]
  const knownIds = new Set(availableIds)
  const matchedIds = uniqueSelected.filter((id) => knownIds.has(id))
  if (!live && matchedIds.length !== uniqueSelected.length) return null
  return matchedIds
}
