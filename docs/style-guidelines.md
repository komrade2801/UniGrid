# Style Guidelines - Unigrid Client

Документ описывает стандарты стилизации, цветовую схему, типографику и паттерны дизайна для клиентского приложения Unigrid.

## Содержание

1. [Цветовая палитра](#цветовая-палитра)
2. [Типографика](#типографика)
3. [Компоненты UI](#компоненты-ui)
4. [Spacing и Layout](#spacing-и-layout)
5. [Тени и Elevation](#тени-и-elevation)
6. [Темная тема](#темная-тема)
7. [Адаптивность](#адаптивность)
8. [Иконки](#иконки)

---

## Цветовая палитра

### Основные цвета

Приложение использует систему цветов на основе CSS-переменных с HSL значениями для поддержки светлой и темной темы.

#### Primary (Основной)
- **Светлая тема**: `280 70% 60%` (фиолетовый)
- **Темная тема**: `280 70% 65%` (более светлый фиолетовый)
- **Использование**: Основные действия, кнопки, акценты, ссылки
- **Foreground**: `280 10% 98%` (почти белый)

#### Secondary (Вторичный)
- **Светлая тема**: `220 15% 90%` (светло-серый)
- **Темная тема**: `220 15% 20%` (темно-серый)
- **Использование**: Вторичные действия, фоны карточек
- **Foreground**: `220 20% 15%` (светлая) / `220 15% 95%` (темная)

#### Accent (Акцент)
- **Светлая тема**: `195 18% 89%` (светло-голубой)
- **Темная тема**: `195 18% 18%` (темно-голубой)
- **Использование**: Дополнительные акценты, sidebar акценты
- **Foreground**: `195 20% 15%` (светлая) / `195 15% 95%` (темная)

#### Destructive (Деструктивный)
- **Светлая тема**: `0 75% 60%` (красный)
- **Темная тема**: `0 70% 55%` (более темный красный)
- **Использование**: Опасные действия, удаление, ошибки
- **Foreground**: `0 10% 98%` (почти белый)

#### Muted (Приглушенный)
- **Светлая тема**: `220 12% 93%` (очень светло-серый)
- **Темная тема**: `220 12% 16%` (темно-серый)
- **Использование**: Фоны, неактивные элементы
- **Foreground**: `220 15% 45%` (светлая) / `220 10% 65%` (темная)

### Фоновые цвета

#### Background
- **Светлая тема**: `220 0% 98%` (почти белый с легким синеватым оттенком)
- **Темная тема**: `220 0% 9%` (очень темный)

#### Card
- **Светлая тема**: `220 5% 96%` (светло-серый)
- **Темная тема**: `220 4% 12%` (темно-серый)
- **Border**: `220 12% 90%` (светлая) / `220 18% 16%` (темная)

#### Sidebar
- **Светлая тема**: `220 6% 94%` (светло-серый)
- **Темная тема**: `220 5% 10%` (темно-серый)
- **Primary**: `280 70% 60%` (светлая) / `280 70% 65%` (темная)
- **Border**: `220 15% 88%` (светлая) / `220 20% 18%` (темная)

#### Popover
- **Светлая тема**: `220 8% 92%` (светло-серый)
- **Темная тема**: `220 6% 15%` (темно-серый)

### Цвета для графиков (Charts)

- **Chart 1**: `280 70% 60%` (фиолетовый) - основной
- **Chart 2**: `195 75% 55%` (голубой) - вторичный
- **Chart 3**: `145 65% 45%` (зеленый) - успех
- **Chart 4**: `35 85% 55%` (оранжевый) - предупреждение
- **Chart 5**: `0 75% 60%` (красный) - ошибка

### Статусные цвета

- **Online**: `rgb(34 197 94)` (зеленый)
- **Away**: `rgb(245 158 11)` (оранжевый)
- **Busy**: `rgb(239 68 68)` (красный)
- **Offline**: `rgb(156 163 175)` (серый)

### Использование цветов в коде

```tsx
// Использование через Tailwind классы
<Button className="bg-primary text-primary-foreground">Кнопка</Button>
<Card className="bg-card border-card-border">Карточка</Card>
<Badge variant="destructive">Удалить</Badge>

// Использование CSS переменных напрямую
<div style={{ backgroundColor: 'hsl(var(--primary))' }} />
```

---

## Типографика

### Шрифты

#### Основной шрифт (Sans)
- **Семейство**: `Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif`
- **CSS переменная**: `--font-sans`
- **Использование**: Основной текст интерфейса, заголовки, кнопки
- **Tailwind класс**: `font-sans`

#### Моноширинный шрифт (Mono)
- **Семейство**: `'SF Mono', Monaco, 'Cascadia Code', 'Roboto Mono', Consolas, monospace`
- **CSS переменная**: `--font-mono`
- **Использование**: Код, технические данные
- **Tailwind класс**: `font-mono`

#### С засечками (Serif)
- **Семейство**: `Georgia, serif`
- **CSS переменная**: `--font-serif`
- **Использование**: Редко, для специальных случаев
- **Tailwind класс**: `font-serif`

### Размеры текста

#### Заголовки
- **H1**: `text-3xl font-bold` (30px, жирный)
  - Используется для главных заголовков страниц
  ```tsx
  <h1 className="text-3xl font-bold">Заголовок страницы</h1>
  ```

- **H2**: `text-2xl font-semibold` (24px, полужирный)
  - Используется для подзаголовков, заголовков секций
  ```tsx
  <h2 className="text-2xl font-semibold">Подзаголовок</h2>
  ```

- **H3**: `text-lg font-semibold` (18px, полужирный)
  - Используется для заголовков карточек, небольших секций
  ```tsx
  <h3 className="text-lg font-semibold">Заголовок карточки</h3>
  ```

#### Основной текст
- **Body**: `text-base` или `text-sm` (16px / 14px)
  - Стандартный размер для основного контента
  ```tsx
  <p className="text-sm">Основной текст</p>
  ```

- **Small**: `text-xs` (12px)
  - Вспомогательный текст, метки, подписи
  ```tsx
  <span className="text-xs text-muted-foreground">Дополнительная информация</span>
  ```

#### Специальные случаи
- **Card Title**: `text-2xl font-semibold leading-none tracking-tight`
- **Card Description**: `text-sm text-muted-foreground`

### Цвета текста

- **Основной**: `text-foreground` (адаптивный цвет)
- **Приглушенный**: `text-muted-foreground` (для второстепенной информации)
- **На цветном фоне**: `text-primary-foreground`, `text-destructive-foreground` и т.д.

### Примеры использования

```tsx
// Заголовок страницы
<div>
  <h1 className="text-3xl font-bold">Панель управления</h1>
  <p className="text-muted-foreground">Описание страницы</p>
</div>

// Заголовок карточки
<CardHeader>
  <CardTitle>Название карточки</CardTitle>
  <CardDescription>Описание карточки</CardDescription>
</CardHeader>
```

---

## Компоненты UI

Приложение использует компоненты на основе shadcn/ui с кастомизацией под проект.

### Кнопки (Button)

#### Варианты
- **default**: Основная кнопка с primary цветом
- **destructive**: Опасные действия (красный)
- **outline**: Контурная кнопка с прозрачным фоном
- **secondary**: Вторичная кнопка
- **ghost**: Прозрачная кнопка без границ

#### Размеры
- **default**: `min-h-9 px-4 py-2` (36px высота)
- **sm**: `min-h-8 px-3 text-xs` (32px высота)
- **lg**: `min-h-10 px-8` (40px высота)
- **icon**: `h-9 w-9` (квадратная кнопка для иконок)

#### Примеры

```tsx
<Button variant="default" size="default">Основная кнопка</Button>
<Button variant="outline" size="sm">Маленькая кнопка</Button>
<Button variant="destructive">Удалить</Button>
<Button variant="ghost" size="icon">
  <Icon className="h-4 w-4" />
</Button>
```

### Карточки (Card)

#### Структура
```tsx
<Card>
  <CardHeader>
    <CardTitle>Заголовок</CardTitle>
    <CardDescription>Описание</CardDescription>
  </CardHeader>
  <CardContent>
    {/* Контент */}
  </CardContent>
  <CardFooter>
    {/* Действия */}
  </CardFooter>
</Card>
```

#### Стили
- **Фон**: `bg-card`
- **Граница**: `border-card-border`
- **Скругление**: `rounded-xl` (12px)
- **Тень**: `shadow-sm`
- **Отступы**: `p-6` для Header/Content/Footer

### Значки (Badge)

#### Варианты
- **default**: Primary цвет с белым текстом
- **secondary**: Вторичный цвет
- **destructive**: Красный для опасных действий
- **outline**: Контурный значок

#### Примеры

```tsx
<Badge variant="default">Новый</Badge>
<Badge variant="secondary">Завершено</Badge>
<Badge variant="destructive">Удалить</Badge>
<Badge variant="outline">Черновик</Badge>
```

### Поля ввода (Input)

#### Стили
- **Высота**: `h-9` (36px, соответствует кнопкам)
- **Скругление**: `rounded-md` (6px)
- **Граница**: `border border-input`
- **Фокус**: `focus-visible:ring-2 focus-visible:ring-ring`

#### Примеры

```tsx
<Input type="text" placeholder="Введите текст" />
<Input type="email" id="email" />
```

### Sidebar

#### Размеры
- **Ширина (развернутый)**: `16rem` (256px)
- **Ширина (свернутый)**: `4rem` (64px)
- **Мобильная ширина**: `18rem` (288px)

#### Цвета
- **Фон**: `bg-sidebar`
- **Текст**: `text-sidebar-foreground`
- **Активный элемент**: `bg-sidebar-primary text-sidebar-primary-foreground`
- **Акцент**: `bg-sidebar-accent text-sidebar-accent-foreground`

---

## Spacing и Layout

### Система отступов

Приложение использует стандартную систему Tailwind с базовым шагом 0.25rem (4px).

#### Основные значения
- **xs**: `0.5rem` (8px) - `p-2`, `m-2`, `gap-2`
- **sm**: `0.75rem` (12px) - `p-3`, `m-3`, `gap-3`
- **md**: `1rem` (16px) - `p-4`, `m-4`, `gap-4`
- **lg**: `1.5rem` (24px) - `p-6`, `m-6`, `gap-6`
- **xl**: `2rem` (32px) - `p-8`, `m-8`, `gap-8`

#### Вертикальные отступы между секциями
- **Стандартный**: `space-y-6` (24px между дочерними элементами)
- **Компактный**: `space-y-4` (16px)
- **Большой**: `space-y-8` (32px)

#### Горизонтальные отступы
- **Стандартный**: `gap-2` или `gap-4` для flex/grid контейнеров
- **Компактный**: `gap-1` для плотных списков

### Отступы страниц

```tsx
// Стандартная страница
<div className="space-y-6">
  {/* Контент */}
</div>

// Страница с дополнительными отступами
<div className="p-4 sm:p-8 space-y-6">
  {/* Контент */}
</div>
```

### Layout паттерны

#### Основной контейнер страницы
```tsx
<div className="space-y-6">
  <div>
    <h1 className="text-3xl font-bold">Заголовок</h1>
    <p className="text-muted-foreground">Описание</p>
  </div>
  {/* Контент */}
</div>
```

#### Заголовок страницы с действиями
```tsx
<div className="flex items-center justify-between gap-4">
  <div>
    <h1 className="text-3xl font-bold">Заголовок</h1>
    <p className="text-muted-foreground">Описание</p>
  </div>
  <Button>Действие</Button>
</div>
```

#### Адаптивный layout
```tsx
<div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
  {/* Контент */}
</div>
```

#### Grid layout
```tsx
<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
  {/* Элементы */}
</div>
```

---

## Тени и Elevation

### Система теней

Приложение использует многоуровневую систему теней для создания глубины.

#### Уровни теней (Light Mode)
- **2xs**: `0px 1px 2px 0px hsl(220 15% 15% / 0.05)`
- **xs**: `0px 1px 3px 0px hsl(220 15% 15% / 0.08)`
- **sm**: `0px 2px 4px 0px hsl(220 15% 15% / 0.06), 0px 1px 2px -1px hsl(220 15% 15% / 0.06)`
- **default**: `0px 4px 6px 0px hsl(220 15% 15% / 0.07), 0px 2px 4px -1px hsl(220 15% 15% / 0.06)`
- **md**: `0px 6px 12px 0px hsl(220 15% 15% / 0.08), 0px 4px 6px -2px hsl(220 15% 15% / 0.08)`
- **lg**: `0px 10px 20px 0px hsl(220 15% 15% / 0.10), 0px 6px 10px -2px hsl(220 15% 15% / 0.08)`
- **xl**: `0px 20px 30px 0px hsl(220 15% 15% / 0.12), 0px 10px 15px -3px hsl(220 15% 15% / 0.10)`
- **2xl**: `0px 25px 50px 0px hsl(220 15% 15% / 0.15)`

#### Использование
- **Карточки**: `shadow-sm`
- **Кнопки (outline)**: `shadow-xs`
- **Модальные окна**: `shadow-lg` или `shadow-xl`
- **Popover**: `shadow-md`

### Система Elevation

Система elevation используется для интерактивных элементов (hover, active состояния).

#### Классы
- **hover-elevate**: Легкое затемнение при наведении (`--elevate-1`)
- **hover-elevate-2**: Более сильное затемнение при наведении (`--elevate-2`)
- **active-elevate**: Затемнение при нажатии (`--elevate-1`)
- **active-elevate-2**: Более сильное затемнение при нажатии (`--elevate-2`)
- **toggle-elevate**: Для переключаемых элементов

#### Значения (Light Mode)
- **elevate-1**: `rgba(0,0,0, .03)` - легкое затемнение
- **elevate-2**: `rgba(0,0,0, .08)` - среднее затемнение

#### Значения (Dark Mode)
- **elevate-1**: `rgba(255,255,255, .04)` - легкое осветление
- **elevate-2**: `rgba(255,255,255, .09)` - среднее осветление

#### Примеры использования

```tsx
// Кнопка с hover эффектом
<Button className="hover-elevate active-elevate-2">Кнопка</Button>

// Кликабельная карточка
<Card className="cursor-pointer hover-elevate" onClick={handleClick}>
  {/* Контент */}
</Card>

// Переключаемый элемент
<div className="toggle-elevate toggle-elevated">
  {/* Контент */}
</div>
```

---

## Темная тема

### Переключение темы

Приложение поддерживает светлую и темную тему. Переключение происходит через компонент `ThemeToggle`.

### Адаптация цветов

Все цвета автоматически адаптируются через CSS переменные. При переключении темы меняется класс `.dark` на корневом элементе.

### Особенности темной темы

1. **Более темные фоны**: Background и card цвета становятся значительно темнее
2. **Более светлый текст**: Foreground цвета становятся светлее для контраста
3. **Усиленные тени**: Тени в темной теме имеют большую непрозрачность
4. **Скорректированные акценты**: Primary и accent цвета немного светлее

### Использование

```tsx
// Цвета автоматически адаптируются
<Card className="bg-card text-card-foreground">
  {/* Контент */}
</Card>

// Явное указание не требуется, но можно использовать
<div className="bg-background text-foreground">
  {/* Контент */}
</div>
```

---

## Адаптивность

### Breakpoints

Приложение использует стандартные breakpoints Tailwind:

- **sm**: `640px` - планшеты (портретная ориентация)
- **md**: `768px` - планшеты (альбомная ориентация)
- **lg**: `1024px` - небольшие десктопы
- **xl**: `1280px` - десктопы
- **2xl**: `1536px` - большие десктопы

### Адаптивные паттерны

#### Адаптивные отступы
```tsx
<div className="p-4 sm:p-6 lg:p-8">
  {/* Контент */}
</div>
```

#### Адаптивные размеры текста
```tsx
<h1 className="text-2xl sm:text-3xl font-bold">Заголовок</h1>
<p className="text-sm sm:text-base">Текст</p>
```

#### Адаптивные grid layouts
```tsx
<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
  {/* Элементы */}
</div>
```

#### Адаптивные flex layouts
```tsx
<div className="flex flex-col sm:flex-row items-center gap-4">
  {/* Элементы */}
</div>
```

#### Адаптивные кнопки
```tsx
<Button className="w-full sm:w-auto">Кнопка</Button>
```

### Мобильная оптимизация

- **Sidebar**: На мобильных устройствах sidebar открывается как drawer
- **Отступы**: Уменьшаются на мобильных (`p-4` вместо `p-8`)
- **Текст**: Может быть меньше на мобильных
- **Grid**: Обычно 1 колонка на мобильных, 2+ на десктопах

---

## Иконки

### Библиотека иконок

Приложение использует **Lucide React** для всех иконок.

### Размеры иконок

#### Стандартные размеры
- **Маленькие**: `h-4 w-4` (16px) - для текста, кнопок, меток
- **Средние**: `h-5 w-5` (20px) - для карточек, списков
- **Большие**: `h-6 w-6` (24px) - для заголовков, акцентов

#### В кнопках
- Иконки в кнопках автоматически получают размер `size-4` (16px)
- Для icon-кнопок используется размер `h-4 w-4`

### Использование

```tsx
import { Calendar, Users, Settings } from "lucide-react";

// Иконка в кнопке
<Button>
  <Calendar className="h-4 w-4 mr-2" />
  Календарь
</Button>

// Иконка в тексте
<div className="flex items-center gap-2">
  <Users className="h-4 w-4 text-muted-foreground" />
  <span>Участники</span>
</div>

// Иконка в карточке
<CardHeader>
  <Calendar className="h-5 w-5 text-muted-foreground" />
</CardHeader>
```

### Цвета иконок

- **По умолчанию**: Наследуют цвет текста
- **Приглушенные**: `text-muted-foreground`
- **Акцентные**: `text-primary` или цветной
- **В кнопках**: Автоматически подстраиваются под цвет кнопки

---

## Скругления (Border Radius)

### Значения

- **sm**: `.1875rem` (3px) - минимальное скругление
- **md**: `.375rem` (6px) - стандартное скругление для кнопок, инпутов
- **lg**: `.5625rem` (9px) - среднее скругление
- **default**: `.5rem` (8px) - базовое значение из CSS переменной `--radius`
- **xl**: `0.75rem` (12px) - для карточек (`rounded-xl`)

### Использование

```tsx
// Кнопки и инпуты
<Button className="rounded-md">Кнопка</Button>
<Input className="rounded-md" />

// Карточки
<Card className="rounded-xl">Карточка</Card>

// Badge
<Badge className="rounded-md">Значок</Badge>
```

---

## Анимации и переходы

### Transition

Большинство интерактивных элементов используют плавные переходы:

```tsx
// Кнопки имеют встроенные transitions
<Button className="transition-transform duration-100 active:scale-[0.97]">
  Кнопка
</Button>
```

### Accordion анимации

Используются встроенные анимации для accordion компонентов:
- **accordion-down**: `0.2s ease-out`
- **accordion-up**: `0.2s ease-out`

---

## Best Practices

### 1. Использование семантических цветов

✅ **Правильно:**
```tsx
<Button variant="destructive">Удалить</Button>
<Badge variant="secondary">Завершено</Badge>
```

❌ **Неправильно:**
```tsx
<Button className="bg-red-500">Удалить</Button>
```

### 2. Консистентные отступы

✅ **Правильно:**
```tsx
<div className="space-y-6">
  <Card>...</Card>
  <Card>...</Card>
</div>
```

❌ **Неправильно:**
```tsx
<div>
  <Card className="mb-6">...</Card>
  <Card className="mb-6">...</Card>
</div>
```

### 3. Адаптивный дизайн

✅ **Правильно:**
```tsx
<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
  <Card>...</Card>
  <Card>...</Card>
</div>
```

❌ **Неправильно:**
```tsx
<div className="grid grid-cols-2">
  <Card>...</Card>
  <Card>...</Card>
</div>
```

### 4. Использование компонентов UI

✅ **Правильно:**
```tsx
<Card>
  <CardHeader>
    <CardTitle>Заголовок</CardTitle>
  </CardHeader>
  <CardContent>Контент</CardContent>
</Card>
```

❌ **Неправильно:**
```tsx
<div className="bg-card rounded-xl p-6">
  <h2 className="text-2xl font-semibold">Заголовок</h2>
  <div>Контент</div>
</div>
```

### 5. Доступность

- Все интерактивные элементы должны иметь четкие focus состояния
- Используйте семантические HTML элементы
- Обеспечьте достаточный контраст текста и фона
- Добавляйте `data-testid` для тестирования

---

## Файлы конфигурации

### Основные файлы стилей

- **`src/index.css`**: Глобальные стили, CSS переменные, утилиты
- **`tailwind.config.ts`**: Конфигурация Tailwind, расширение темы
- **`postcss.config.js`**: Конфигурация PostCSS

### Структура компонентов

- **`src/components/ui/`**: Базовые UI компоненты (shadcn/ui)
- **`src/components/`**: Бизнес-компоненты приложения

---

## Заключение

Следование этим guidelines обеспечивает:
- **Консистентность** дизайна во всем приложении
- **Поддерживаемость** кода
- **Адаптивность** на всех устройствах
- **Доступность** для всех пользователей
- **Производительность** за счет оптимизированных стилей

При создании новых компонентов или страниц всегда обращайтесь к этому документу для соблюдения стандартов проекта.

