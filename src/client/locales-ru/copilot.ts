/**
 * Russian dictionary for the GitHub Copilot (subscription) tab.
 *
 * Mirrors `copilot/locales.ts` key for key, wording taken from `en`. The shared
 * account-pool card is spread from `account-pool.ts`, so this file only carries
 * the keys the Copilot card itself owns.
 */
import type { CopilotLocaleKey } from '../copilot/locales.ts'
import { accountPoolRu } from './account-pool.ts'

export const dictionary: Record<CopilotLocaleKey, string> = {
  ...accountPoolRu,
  title: 'GitHub Copilot',
  pageDesc: 'Вход по коду устройства GitHub; квота подписки расходуется на этом аккаунте.',
  loading: 'Загрузка…',
  signIn: 'Войти в GitHub',
  signInPending: 'Ожидание подтверждения в GitHub',
  signInCode: 'Введите этот код на GitHub',
  signInOpen: 'Открыть страницу авторизации',
  cancelSignIn: 'Отменить вход',
  poolHolds: 'В пуле уже {count} аккаунт(ов); новый вход в этом процессе не начинался.',
  modelsSection: 'Модели',
  otherGroup: 'Прочее',
  modelsHint: 'В выборе моделей появляются только отмеченные строки. Каталог берётся из живого списка Copilot, офлайн — из последнего снимка.',
  refreshCatalog: 'Обновить каталог',
  refreshingCatalog: 'Обновление…',
  selectAll: 'Выбрать все',
  unselectAll: 'Снять все',
  enhanced: 'Размышления и контекст',
  defaultReasoningEffort: 'Уровень reasoning по умолчанию',
  defaultReasoningEffortHint: 'Показываются только уровни, которые поддерживают отмеченные модели; пусто — значение модели.',
  defaultEffortAuto: 'Как у модели',
  effortLow: 'Низкий (low)',
  effortMedium: 'Средний (medium)',
  effortHigh: 'Высокий (high)',
  effortXhigh: 'Очень высокий (xhigh)',
  effortMax: 'Максимальный (max)',
  contextWindowHint: 'По умолчанию берётся длина контекста из каталога; можно переопределить для модели.',
  contextWindowSection: 'Контекстное окно модели',
  contextWindowReset: 'Сбросить',
  contextWindowResetAll: 'Сбросить все',
  contextWindowResetAllConfirm: 'Сбросить контекстные окна всех моделей до значений каталога?',
  contextWindowNoneEnabled: 'Модели ещё не отмечены.',
  invalidCapacity: 'Неверная ёмкость: {value}',
  save: 'Сохранить',
  saving: 'Сохранение…',
  tokens: 'токенов',
  refreshQuota: 'Обновить квоту',
  refreshingQuota: 'Обновление…',
  authMethod: 'Способ входа',
  authMethodOauth: 'Вход по коду устройства GitHub',
  planUnknown: 'Тариф неизвестен',
  routeOwned: 'Маршрут модели обслуживает этот плагин',
  routeConflict: 'Маршрут модели занят другим провайдером: {detail}. Удалите дублирующую настройку и повторите.',
  riskNote: 'Риск: линия отправляет запросы от имени официального клиента и может нарушать условия обслуживания GitHub.',
  moreNotes: 'Подробнее',
  storageNote: 'Токен GitHub и сессионный токен хранятся только в зашифрованном хранилище этой машины и не попадают в веб-ответы.',
}
