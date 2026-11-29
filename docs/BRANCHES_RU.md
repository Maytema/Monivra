# Ветки репозитория: что оставить и что удалить (29.11.2026)

Удалять ветки из этой сессии нельзя: прокси запрещает и удаление через API, и `git push --delete`. Список для ручного удаления на странице github.com/Maytema/monivra/branches (значок корзины у ветки).

## Оставить
| Ветка | Зачем |
| --- | --- |
| main | Первое приложение (js/), с неё GitHub Pages; правило проекта: не менять |
| rn-migration | Основная ветка нового приложения, сюда идут все изменения и от неё запускается сборка |
| perf-lab | Тестовая: замеры скорости и пробные варианты, в main ничего не идёт без проверки |
| mobile-builds | Сюда CI кладёт собранные APK (в ней 190+ служебных коммитов) |
| signed-builds | Подписанные APK владельца |
| android-builds | Источник apksigner.jar и ранние сборки первого приложения |
| android-first-apk | Сборка APK первого приложения (workflow android.yml запускается на ней); правило проекта: не менять |

## Можно удалить: все коммиты уже внутри rn-migration, ничего не потеряется
Если ветка понадобится, её можно восстановить из указанного коммита (git branch имя коммит).

| Ветка | Коммит |
| --- | --- |
| docs/react-native-architecture | d74abfcfa |
| docs/where-to-look | 253c433c8 |
| feat/auto-post-due | 2ec8a27a9 |
| feat/budget-details | ea2f471af |
| feat/budget-header-add | 091e55cce |
| feat/budget-period | d00a067cc |
| feat/due-payments | b55a5343d |
| feat/notice-targets | 2fb6b9647 |
| feat/original-parity | 935279a31 |
| feat/page-swipe-fab | 9bbdbb0a4 |
| feat/parity-export-deletion-empty | 71a852914 |
| feat/saved-notice | 0d50d9609 |
| feat/schedule-rules | 793fb143e |
| feat/scheduled-flow-preview | 515af2c45 |
| fix/cents-and-option-rows | eda6dd732 |
| fix/multi-select-sheet | 416cc6722 |
| fix/pages-deploy | 5bf5d4864 |
| fix/sheet-footer-layout | 754cb35ab |
| keyboard-policy | d04b8ab89 |
| refactor/architecture-cleanup | c865e7dd5 |
| rn-native-pager | 0ddd0b5eb |
| updates | 98f45759d |
| wip-next | 06a92df7d |

## Решить владельцу: в этих ветках есть коммиты, которых нет в rn-migration
| Ветка | Уникальных коммитов | Последний коммит |
| --- | ---: | --- |
| audit-results | 9 | 2026-11-14 |
| audit/parity-performance | 22 | 2026-11-15 |
| backup-before-cleanup | 5 | 2026-10-26 |
| cleanup | 19 | 2026-10-30 |
| docs/payments-budgets-plan | 1 | 2026-11-02 |
| experiments | 1 | 2026-11-03 |
