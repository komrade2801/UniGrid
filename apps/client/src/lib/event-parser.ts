import { format, addDays, addWeeks, addMonths, setDay, parse, startOfDay } from "date-fns";
import { ru } from "date-fns/locale";

export interface ParsedEvent {
  title: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  recurring?: boolean;
  recurrencePattern?: {
    type: "daily" | "weekly" | "monthly" | "custom";
    interval: number;
    daysOfWeek?: number[];
    endDate?: string;
    endAfterOccurrences?: number;
  };
}

const DAYS_MAP: Record<string, number> = {
  "понедельник": 1,
  "вторник": 2,
  "среда": 3,
  "четверг": 4,
  "пятница": 5,
  "суббота": 6,
  "воскресенье": 0,
  "пн": 1,
  "вт": 2,
  "ср": 3,
  "чт": 4,
  "пт": 5,
  "сб": 6,
  "вс": 0,
};

const MONTHS_MAP: Record<string, number> = {
  "января": 0,
  "февраля": 1,
  "марта": 2,
  "апреля": 3,
  "мая": 4,
  "июня": 5,
  "июля": 6,
  "августа": 7,
  "сентября": 8,
  "октября": 9,
  "ноября": 10,
  "декабря": 11,
};

export function parseEventInput(input: string): ParsedEvent {
  let text = input.toLowerCase().trim();
  const result: ParsedEvent = { title: input };

  // Парсинг периодичности
  const dailyMatch = text.match(/каждый день|ежедневно/);
  if (dailyMatch) {
    result.recurring = true;
    result.recurrencePattern = {
      type: "daily",
      interval: 1,
    };
    text = text.replace(dailyMatch[0], "").trim();
  }

  const weeklyMatch = text.match(/каждую неделю|еженедельно/);
  if (weeklyMatch) {
    result.recurring = true;
    result.recurrencePattern = {
      type: "weekly",
      interval: 1,
    };
    text = text.replace(weeklyMatch[0], "").trim();
  }

  const monthlyMatch = text.match(/каждый месяц|ежемесячно/);
  if (monthlyMatch) {
    result.recurring = true;
    result.recurrencePattern = {
      type: "monthly",
      interval: 1,
    };
    text = text.replace(monthlyMatch[0], "").trim();
  }

  // Парсинг дней недели для еженедельных событий
  const weekdaysMatch = text.match(/по (понедельникам?|вторникам?|средам?|четвергам?|пятницам?|субботам?|воскресеньям?)(,? и (понедельникам?|вторникам?|средам?|четвергам?|пятницам?|субботам?|воскресеньям?))?/);
  if (weekdaysMatch) {
    const days: number[] = [];
    const firstDay = weekdaysMatch[1].replace(/ам$/, "").replace(/м$/, "");
    const dayNum = DAYS_MAP[firstDay];
    if (dayNum !== undefined) days.push(dayNum);

    if (weekdaysMatch[3]) {
      const secondDay = weekdaysMatch[3].replace(/ам$/, "").replace(/м$/, "");
      const secondDayNum = DAYS_MAP[secondDay];
      if (secondDayNum !== undefined) days.push(secondDayNum);
    }

    result.recurring = true;
    result.recurrencePattern = {
      type: "weekly",
      interval: 1,
      daysOfWeek: days,
    };
    text = text.replace(weekdaysMatch[0], "").trim();
  }

  // Специфичный день недели (например "каждый понедельник")
  const everyWeekdayMatch = text.match(/каждый (понедельник|вторник|среда|четверг|пятница|суббота|воскресенье)/);
  if (everyWeekdayMatch) {
    const dayNum = DAYS_MAP[everyWeekdayMatch[1]];
    result.recurring = true;
    result.recurrencePattern = {
      type: "weekly",
      interval: 1,
      daysOfWeek: [dayNum],
    };
    text = text.replace(everyWeekdayMatch[0], "").trim();
  }

  // Парсинг даты
  const todayMatch = text.match(/сегодня/);
  if (todayMatch) {
    result.date = format(new Date(), "yyyy-MM-dd");
    text = text.replace(todayMatch[0], "").trim();
  }

  const tomorrowMatch = text.match(/завтра/);
  if (tomorrowMatch) {
    result.date = format(addDays(new Date(), 1), "yyyy-MM-dd");
    text = text.replace(tomorrowMatch[0], "").trim();
  }

  // День недели (следующий)
  const weekdayMatch = text.match(/(понедельник|вторник|среда|четверг|пятница|суббота|воскресенье)/);
  if (weekdayMatch && !result.date) {
    const dayNum = DAYS_MAP[weekdayMatch[1]];
    const targetDate = setDay(new Date(), dayNum, { weekStartsOn: 1 });
    const today = new Date();
    if (targetDate <= today) {
      result.date = format(addWeeks(targetDate, 1), "yyyy-MM-dd");
    } else {
      result.date = format(targetDate, "yyyy-MM-dd");
    }
    text = text.replace(weekdayMatch[0], "").trim();
  }

  // Дата в формате "15 января" или "15.01"
  const dateMonthMatch = text.match(/(\d{1,2})\s+(января|февраля|марта|апреля|мая|июня|июля|августа|сентября|октября|ноября|декабря)/);
  if (dateMonthMatch) {
    const day = parseInt(dateMonthMatch[1]);
    const monthNum = MONTHS_MAP[dateMonthMatch[2]];
    const year = new Date().getFullYear();
    result.date = format(new Date(year, monthNum, day), "yyyy-MM-dd");
    text = text.replace(dateMonthMatch[0], "").trim();
  }

  const dateNumericMatch = text.match(/(\d{1,2})\.(\d{1,2})/);
  if (dateNumericMatch && !result.date) {
    const day = parseInt(dateNumericMatch[1]);
    const month = parseInt(dateNumericMatch[2]) - 1;
    const year = new Date().getFullYear();
    result.date = format(new Date(year, month, day), "yyyy-MM-dd");
    text = text.replace(dateNumericMatch[0], "").trim();
  }

  // Парсинг времени "в 14:30" или "с 10:00 до 11:00"
  const timeRangeMatch = text.match(/с (\d{1,2}):(\d{2}) до (\d{1,2}):(\d{2})/);
  if (timeRangeMatch) {
    result.startTime = `${timeRangeMatch[1].padStart(2, '0')}:${timeRangeMatch[2]}`;
    result.endTime = `${timeRangeMatch[3].padStart(2, '0')}:${timeRangeMatch[4]}`;
    text = text.replace(timeRangeMatch[0], "").trim();
  }

  const singleTimeMatch = text.match(/в (\d{1,2}):(\d{2})/);
  if (singleTimeMatch && !result.startTime) {
    result.startTime = `${singleTimeMatch[1].padStart(2, '0')}:${singleTimeMatch[2]}`;
    // По умолчанию 1 час
    const [hours, minutes] = result.startTime.split(':');
    const endHour = (parseInt(hours) + 1).toString().padStart(2, '0');
    result.endTime = `${endHour}:${minutes}`;
    text = text.replace(singleTimeMatch[0], "").trim();
  }

  // Очистка лишних слов и установка названия
  text = text.replace(/\s+/g, ' ').trim();
  if (text) {
    result.title = text;
  }

  return result;
}
