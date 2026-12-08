/**
 * Russian wording of the CodeArts tab.
 *
 * Same shape as the other language-pack files here: one `Record<Key, string>`
 * over the tab's own keys, spreading the shared account-pool labels first so the
 * card's inherited rows read in Russian too. The declared fallback is `en`, so a
 * key this file misses would not fail the build without the Record type below;
 * with it, a key added to the zh side breaks compilation until it is translated.
 */
import { accountPoolRu } from './account-pool.ts'
import type { CodeartsLocaleKey } from '../codearts/locales.ts'

export const dictionary: Record<CodeartsLocaleKey, string> = {
  ...accountPoolRu,
  title: 'Huawei Cloud CodeArts',
  pageDesc: 'Войдите аккаунтом Huawei Cloud, чтобы управлять аккаунтами, моделями и квотой CodeArts.',
  loading: 'Загрузка…',

  signingIn: 'Вход…',
  loginIdle: 'Вход ещё не начинался.',
  loginHaveAccounts: 'В пуле уже {count} доступных аккаунт(ов). Нажмите «Добавить аккаунт» выше, чтобы добавить ещё.',
  loginPending: 'Завершите вход и авторизацию в браузере — карточка продолжит сама.',
  loginComplete: 'Вход выполнен, аккаунт добавлен в пул.',
  loginCompletedAt: 'Вход выполнен: {time}',
  loginCompleteNoAccount: 'Вход завершился, но этого аккаунта уже нет в пуле (возможно, он удалён).',
  loginError: 'Не удалось войти.',
  loginRetryable: 'Это временная ошибка — можно начать вход заново.',
  loginNotRetryable: 'Ошибка сама не исчезнет: проверьте сеть и права аккаунта, затем начните вход снова.',
  authorizeUrl: 'Страница авторизации',
  openAuthorizeUrl: 'Открыть страницу авторизации',
  loginExpiresAt: 'Ссылка действует до {time}; после этого начните вход заново.',
  cancelLogin: 'Отменить вход',
  cancelLoginBusy: 'Отмена…',

  manualCallback: 'Вставить адрес callback',
  manualCallbackHint: 'Если браузер не смог вернуться на локальный адрес, вставьте полный адрес callback.',
  manualCallbackPlaceholder: 'Полный адрес callback',
  manualCallbackSubmit: 'Отправить адрес',
  manualCallbackSubmitting: 'Отправка…',
  manualCallbackEmpty: 'Сначала вставьте адрес callback.',

  diagnostics: 'Состояние чтения',
  quotaErrorLabel: 'Не удалось прочитать квоту',
  catalogErrorLabel: 'Не удалось прочитать каталог моделей',
  quotaRefresh: 'Обновить квоту',
  quotaRefreshing: 'Обновление…',

  modelsSection: 'Модели',
  modelsHint: 'Отмеченные модели появляются в выборе модели; описание возможностей приходит из каталога.',
  modelsUnavailable: 'Пока нет моделей для показа.',
  refreshCatalog: 'Обновить каталог',
  refreshingCatalog: 'Обновление…',
  selectAll: 'Выбрать все',
  unselectAll: 'Снять все',
  modelChecklistCount: '{count}/{total}',
  benefitModel: 'Временная льгота',

  contextWindowSection: 'Контекстные окна моделей',
  contextWindowHint: 'По умолчанию используется окно из каталога; можно переопределить ёмкость для сжатия и переполнения DSH.',
  contextWindowNoneEnabled: 'Ни одна модель не отмечена. Отметьте модель выше — здесь появится настройка её окна.',
  contextWindowReset: 'Вернуть значение по умолчанию',
  contextWindowResetAll: 'Вернуть все значения',
  tokens: 'токенов',
  save: 'Сохранить',
  saving: 'Сохранение…',
  invalidCapacity: 'Неверная ёмкость: {value}',

  connection: 'Соединение',
  testConnection: 'Проверить соединение',
  testingConnection: 'Проверка…',
  connectionOk: 'Соединение работает',
  connectionLatency: 'Туда и обратно: {ms} мс',
  connectionFailed: 'Ошибка соединения: {detail}',
  routeOwned: 'Этот плагин обслуживает маршрут модели.',
  routeConflict: 'Маршрут модели занят другим провайдером: {detail}. Удалите дублирующую настройку в DSH и перезагрузите.',
}
