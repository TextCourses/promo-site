import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowRight, Check, ChevronLeft, Code2, Menu, Terminal } from 'lucide-react'
import { motion, AnimatePresence } from 'motion/react'
import { Link } from 'react-router-dom'
import MediaSlot from '@/components/MediaSlot'
import MotionPolicyProvider from '@/components/motion/MotionPolicyProvider'
import HeroEntrance from '@/components/motion/HeroEntrance'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet'
import { useQuizFlow, useQuizStepFocus } from '@/lib/quizNavigation'
import { GOALS, reachGoal } from '@/lib/metrikaGoals'

const questions = [
  { id: 'experience', type: 'single_choice', question: 'Какой у вас текущий опыт в тестировании или IT?', hint: 'Выберите наиболее близкий вариант', options: ['Совсем нет опыта, хочу войти в IT с нуля', 'Учу теорию тестирования самостоятельно', 'Работаю ручным QA (Manual), хочу в автоматизацию', 'Знаю основы Python / другого языка программирования'] },
  { id: 'goal', type: 'multi_select', question: 'Какая цель для вас сейчас наиболее актуальна?', hint: 'Можно выбрать несколько ответов', options: ['Попробовать себя в тестировании и понять, подходит ли направление', 'Повысить квалификацию в QA и перейти на следующий уровень', 'Работать удалённо на компьютере', 'Получить дополнительный доход'] },
  { id: 'time', type: 'single_choice', question: 'Сколько времени вам комфортно уделять обучению?', hint: 'Текстовый формат позволяет учиться асинхронно', options: ['1–2 часа вечером после основной работы', '3–5 часов в неделю на выходных', 'Более 6 часов в неделю в свободном темпе'] },
  { id: 'channel', type: 'single_choice', question: 'Где вам удобнее получить персональный чек-лист?', hint: 'Финальный шаг перед получением персонального плана', options: ['В Telegram', 'В МАХ'] },
] as const

// Текст под заголовком финального экрана квиза.
// Сегмент определяется ответом на вопрос 1, время — номером ответа на вопрос 3
// (1-й, 2-й, 3-й вариант по порядку). Чтобы поменять формулировку, правьте строки ниже.
const FINAL_SUBTITLE = {
  beginner: [
    'Стратегия, как войти в QA с нуля в темпе 1-2 часа в неделю',
    'Стратегия, как войти в QA с нуля в темпе 3-5 часов в неделю',
    'Стратегия, как войти в QA с нуля в темпе 6+ часов в неделю',
  ],
  skilled: [
    'Стратегия перехода в AQA с нуля в темпе 1-2 часа в неделю',
    'Стратегия перехода в AQA с нуля в темпе 3-5 часов в неделю',
    'Стратегия перехода в AQA с нуля в темпе 6+ часов в неделю',
  ],
} as const

// Запасной текст, если ответа на вопрос 3 нет
const FINAL_SUBTITLE_FALLBACK = {
  beginner: 'Стратегия, как войти в QA с нуля',
  skilled: 'Стратегия перехода в AQA с нуля',
} as const

function Header(): JSX.Element {
  const links = [{ label: 'Практика', href: '#practice' }, { label: 'Подход', href: '#method' }, { label: 'Чек-лист', href: '#quiz' }]
  return <header className="sticky top-0 z-40 border-b border-border bg-bg/90 backdrop-blur">
    <nav aria-label="Главная навигация" className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6 md:px-8">
      <a href="#top" className="font-display text-lg font-bold text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">Text<span className="text-accent">Courses</span></a>
      <div className="hidden items-center gap-6 md:flex">{links.map(link => <a key={link.href} href={link.href} className="text-sm text-fg-2 transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">{link.label}</a>)}</div>
      <Sheet><SheetTrigger asChild><Button variant="ghost" size="icon" className="min-h-[44px] min-w-[44px] md:hidden" aria-label="Открыть меню"><Menu className="size-5" /></Button></SheetTrigger><SheetContent><div className="mt-10 flex flex-col gap-3 pl-6">{links.map(link => <a key={link.href} href={link.href} className="min-h-[44px] py-3 text-lg text-fg hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">{link.label}</a>)}</div></SheetContent></Sheet>
    </nav>
  </header>
}

// yclid приходит из Директа один раз, при первом заходе. Сохраняем его на
// вкладку, чтобы он не терялся при перезагрузке или возврате на страницу —
// иначе офлайн-конверсия в Метрику уйдёт без привязки к объявлению.
const YCLID_STORAGE_KEY = 'textcourses:yclid'
const YCLID_RE = /^\d{1,32}$/

function yclidFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  const fromUrl = new URLSearchParams(window.location.search).get('yclid')
  return fromUrl && YCLID_RE.test(fromUrl) ? fromUrl : null
}

function yclidFromStorage(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const saved = window.sessionStorage.getItem(YCLID_STORAGE_KEY)
    return saved && YCLID_RE.test(saved) ? saved : null
  } catch {
    return null
  }
}

// Чистое чтение: используется как lazy-инициализатор состояния.
function readYclid(): string | null {
  return yclidFromUrl() ?? yclidFromStorage()
}

// Запись вынесена из рендера — побочные эффекты не должны жить в теле
// компонента. Новый yclid перетирает старый: атрибуция по последнему клику.
function saveYclid(value: string | null): void {
  if (!value) return
  try {
    window.sessionStorage.setItem(YCLID_STORAGE_KEY, value)
  } catch {
    // sessionStorage недоступен — работаем только с yclid из текущего URL.
  }
}

// Просмотр квиза отправляется один раз за загрузку страницы, а не за
// монтирование: переход на /privacy и обратно перемонтирует Quiz и не должен
// дублировать цель (правило из docs/landing-map.md §4).
let quizViewSent = false

function Quiz(): JSX.Element {
  const { currentQuestion, stepIndex, answers, answerQuestion, continueCurrentQuestion, goBack, isComplete } = useQuizFlow(questions)
  const headingRef = useRef<HTMLHeadingElement>(null)
  useQuizStepFocus(headingRef, stepIndex)

  // Аналитика: цель «просмотр квиза» — карточка попала во вьюпорт.
  // Нужна, чтобы отличать «не доскроллили до квиза» от «увидели, но не ответили».
  // Отправляется один раз за загрузку, ошибка аналитики квиз не ломает.
  const quizRootRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = quizRootRef.current
    if (!node || quizViewSent) return
    if (typeof IntersectionObserver === 'undefined') {
      // Старые webview без IntersectionObserver: считаем, что квиз показан,
      // иначе такие визиты молча выпадут из знаменателя.
      quizViewSent = true
      reachGoal(GOALS.quizView)
      return
    }
    const observer = new IntersectionObserver((entries) => {
      if (quizViewSent || !entries.some(entry => entry.isIntersecting)) return
      quizViewSent = true
      reachGoal(GOALS.quizView)
      observer.disconnect()
    }, { threshold: 0.3 })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const chooseMulti = (value: string): void => {
    if (!currentQuestion) return
    const selected = Array.isArray(answers[currentQuestion.id]) ? answers[currentQuestion.id] as string[] : []
    answerQuestion(currentQuestion, selected.includes(value) ? selected.filter(item => item !== value) : [...selected, value])
  }
  const experience = answers.experience
  const isExperiencedManualQa = experience === 'Работаю ручным QA (Manual), хочу в автоматизацию'
  const route = isExperiencedManualQa ? 'skilled' : 'beginner'
  const [yclid] = useState<string | null>(readYclid)
  useEffect(() => {
    saveYclid(yclidFromUrl())
  }, [])
  const startPayload = yclid ? `${route}_${yclid}` : route
  const encodedStartPayload = encodeURIComponent(startPayload)
  const checklistLink = answers.channel === 'В МАХ'
    ? `https://max.ru/se13836139_bot?start=${encodedStartPayload}`
    : `https://t.me/textcourses_group_bot?start=${encodedStartPayload}`
  const messenger = answers.channel === 'В МАХ' ? 'max' : 'tg'
  const timeQuestion = questions.find(question => question.id === 'time')
  const timeIndex = timeQuestion ? (timeQuestion.options as readonly string[]).indexOf(String(answers.time ?? '')) : -1
  const finalSubtitle = FINAL_SUBTITLE[route][timeIndex] ?? FINAL_SUBTITLE_FALLBACK[route]

  // Аналитика (09.11.2026): цель Метрики на каждый пройденный шаг квиза.
  // Каждая цель отправляется один раз за загрузку страницы, даже если
  // посетитель возвращался кнопкой «Назад».
  const sentStepsRef = useRef<Set<number>>(new Set())
  const prevStepRef = useRef(stepIndex)
  useEffect(() => {
    const prevStep = prevStepRef.current
    prevStepRef.current = stepIndex
    if (stepIndex <= prevStep) return
    const passed = stepIndex
    if (sentStepsRef.current.has(passed)) return
    sentStepsRef.current.add(passed)
    const stepGoals = [GOALS.quizStep1, GOALS.quizStep2, GOALS.quizStep3, GOALS.quizStep4]
    const goal = stepGoals[passed - 1]
    if (!goal) return
    reachGoal(goal, passed === 4 ? { segment: route, messenger } : { segment: route })
    if (passed === 1) reachGoal(route === 'skilled' ? GOALS.segmentSkilled : GOALS.segmentBeginner)
  }, [stepIndex, route, messenger])

  // Аналитика: клик по кнопке перехода в бот. Переход не задерживается.
  const trackBotClick = (): void => {
    const params = { segment: route, messenger }
    reachGoal(GOALS.botClick, params)
    reachGoal(messenger === 'max' ? GOALS.botMax : GOALS.botTg, params)
  }
  return <section id="quiz" className="bg-surface-2 py-16 md:py-24 lg:py-32"><div className="mx-auto max-w-5xl px-6 md:px-8"><div className="grid gap-10 lg:grid-cols-[0.78fr_1.22fr] lg:items-start lg:gap-y-7"><div className="order-1"><p className="font-mono text-sm text-accent">// PERSONAL_QA_ROUTE</p><h2 className="mt-4 font-display text-2xl font-bold leading-tight text-fg md:text-3xl">Получите персональный план входа и роста в профессии QA-инженер, ответив всего на 4 вопроса</h2><p className="mt-4 max-w-prose leading-relaxed text-fg-2">Опрос займёт около минуты — этого достаточно, чтобы понять, с какого шага начинать именно вам. В конце получите чек-лист под ваш уровень</p></div><div ref={quizRootRef} className="order-2 min-w-0 scroll-mt-20 border border-border bg-bg p-5 shadow-[0_16px_40px_color-mix(in_oklab,var(--color-fg)_10%,transparent)] md:p-8 lg:col-start-2 lg:row-span-2" id="quiz-start" data-quiz-flow-root data-quiz-flow-id="qa-route"><div className="mb-4 flex items-center justify-between gap-4"><span className="font-mono text-sm text-accent" data-quiz-progress>{isComplete ? 'ГОТОВО' : `ВОПРОС ${stepIndex + 1} / 4`}</span>{stepIndex > 0 && !isComplete ? <Button type="button" variant="ghost" size="sm" onClick={goBack} data-quiz-back><ChevronLeft className="size-4" /> Назад</Button> : null}</div><div className="mb-7 flex items-center gap-2" role="progressbar" aria-label="Прогресс опроса" aria-valuemin={0} aria-valuemax={4} aria-valuenow={isComplete ? 4 : stepIndex}>{[0, 1, 2, 3].map(index => <span key={index} className={`size-3 rounded-full border transition-colors duration-200 ${index < (isComplete ? 4 : stepIndex) ? 'border-accent bg-accent' : 'border-border bg-surface'}`} />)}</div><AnimatePresence mode="wait">{!isComplete && currentQuestion ? <motion.div key={currentQuestion.id} initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} exit={{opacity:0,y:-8}} transition={{duration:0.2}} data-question-id={currentQuestion.id}><p className="text-sm text-muted">{currentQuestion.hint}</p><h3 ref={headingRef} tabIndex={-1} className="mt-3 font-display text-2xl font-bold text-fg" data-quiz-question-text>{currentQuestion.question}</h3><div className="mt-6 space-y-3" role={currentQuestion.type === 'multi_select' ? 'group' : 'radiogroup'}>{currentQuestion.options.map(option => { const active = currentQuestion.type === 'multi_select' ? Array.isArray(answers[currentQuestion.id]) && (answers[currentQuestion.id] as string[]).includes(option) : answers[currentQuestion.id] === option; return <Button key={option} type="button" variant="outline" role={currentQuestion.type === 'multi_select' ? 'checkbox' : 'radio'} aria-checked={Boolean(active)} onClick={() => currentQuestion.type === 'multi_select' ? chooseMulti(option) : answerQuestion(currentQuestion, option)} className={`h-auto min-h-[52px] w-full min-w-0 items-start justify-start whitespace-normal break-words border px-4 py-3 text-left text-sm leading-tight md:h-9 md:items-center md:text-base md:leading-snug ${active ? 'border-accent bg-accent/10 text-fg' : 'border-border text-fg-2'}`}>{active ? <Check className="mr-3 size-4 shrink-0 text-accent" /> : <span className="mr-3 size-4 shrink-0 border border-border" />}{option}</Button> })}</div>{currentQuestion.type === 'multi_select' ? <Button type="button" className="mt-6 w-full" disabled={!Array.isArray(answers[currentQuestion.id]) || (answers[currentQuestion.id] as string[]).length === 0} onClick={continueCurrentQuestion} data-quiz-continue>Продолжить <ArrowRight className="size-4" /></Button> : null}</motion.div> : <motion.div key="complete" initial={{opacity:0,y:12}} animate={{opacity:1,y:0}} transition={{duration:0.2}} data-quiz-contact-state="true"><h3 ref={headingRef} tabIndex={-1} className="font-display text-2xl font-bold text-fg">Поздравляем. Ваш персональный чек-лист готов!</h3><p className="mt-3 text-fg-2">{finalSubtitle}</p><Button asChild className="mt-6 w-full"><a href={checklistLink} onClick={trackBotClick}>Забрать чек-лист <ArrowRight className="size-4" /></a></Button></motion.div>}</AnimatePresence></div><div className="order-3 overflow-hidden border border-border bg-bg lg:col-start-1 lg:row-start-2"><MediaSlot id="quiz.quiz_preview_image.0" alt="Персональный чек-лист развития QA-инженера" className="aspect-[4/3] w-full object-cover" /></div></div></div></section>
}

export default function Main(): JSX.Element { return <MotionPolicyProvider><a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:bg-accent focus:px-4 focus:py-3 focus:text-accent-on">Перейти к содержимому</a><div id="top" className="min-h-screen bg-bg font-body text-fg"><Header /><main id="main-content"><section className="relative overflow-x-clip border-b border-border"><div className="pointer-events-none absolute inset-0 opacity-30 [background-image:linear-gradient(var(--color-border)_1px,transparent_1px),linear-gradient(90deg,var(--color-border)_1px,transparent_1px)] [background-size:36px_36px]" aria-hidden="true" /><div className="relative mx-auto max-w-7xl px-6 py-16 md:px-8 md:py-24 lg:py-32"><div className="grid gap-12 lg:grid-cols-[0.78fr_1.22fr] lg:items-center"><HeroEntrance><p className="font-mono text-sm text-accent">TextCourses / QA PRACTICE</p><h1 className="mt-5 max-w-3xl font-display text-4xl font-bold leading-[1.08] text-fg md:text-5xl lg:text-6xl">Узнай, с чего начать или куда расти в QA-инженерии</h1><p className="mt-6 max-w-prose text-lg leading-relaxed text-fg-2">Практика на реальном веб-продукте «QA TEST MASTER» без видеолекций и воды. Авторский метод инженера с 10-летним опытом в тестировании.</p><ul className="mt-7 space-y-3 text-sm leading-relaxed text-fg-2"><li className="flex gap-3"><Check className="mt-0.5 size-4 shrink-0 text-accent" />Выжимка опыта уровня банков и e-commerce в стеке с нейросетями</li><li className="flex gap-3"><Check className="mt-0.5 size-4 shrink-0 text-accent" />Два рабочих проекта в портфолио после обучения</li><li className="flex gap-3"><Check className="mt-0.5 size-4 shrink-0 text-accent" />Практика на реальной системе «QA TEST MASTER» и рабочих задачах</li></ul><div className="mt-8"><Button size="lg" asChild className="cta-pulse min-h-[52px] w-full px-8 text-base md:w-auto md:px-10 md:text-lg"><a href="#quiz-start">Получить чек-лист <ArrowRight className="size-5" /></a></Button><p className="mt-3 text-sm text-muted">4 вопроса — ваш бесплатный персональный план для старта в QA с нуля или перехода в автоматизацию</p></div></HeroEntrance><div className="relative"><div className="absolute -left-3 -top-3 font-mono text-xs text-accent">QA_TEST_MASTER / RUN 01</div><div className="overflow-hidden border border-border bg-surface shadow-[0_22px_50px_color-mix(in_oklab,var(--color-fg)_14%,transparent)]"><MediaSlot id="hero.image_hero.0" priority alt="Практика тестирования на реальном продукте QA TEST MASTER" className="aspect-[16/9] w-full object-cover" /><div className="flex items-center justify-between border-t border-border px-4 py-3 font-mono text-xs text-muted"><span className="flex items-center gap-2"><Terminal className="size-4 text-accent" />pytest / QA_TEST_MASTER</span><span className="text-accent">passed</span></div></div></div></div><a href="#method" className="hook-float mx-auto mt-12 flex min-h-[44px] max-w-3xl items-center justify-center gap-2 text-center text-lg font-semibold italic leading-relaxed text-fg-2 transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring md:text-xl">Почему на техсобесе QA заваливают уже на втором вопросе — ниже <ArrowDown className="size-5 shrink-0" /></a></div></section><section id="method" className="bg-surface py-16 md:py-24 lg:py-32"><div className="mx-auto grid max-w-7xl gap-12 px-6 md:px-8 lg:grid-cols-[0.85fr_1.15fr]"><div><p className="font-mono text-sm text-accent">// WHY_THEORY_FAILS</p><h2 className="mt-4 font-display text-3xl font-bold leading-tight text-fg md:text-4xl">Дело не в способностях, а в подходе</h2><p className="mt-5 max-w-prose leading-relaxed text-fg-2">На видеокурсах вы смотрите лекции: без практики материал не усваивается, и на собеседовании нечего вспомнить.</p><p className="mt-5 max-w-prose leading-relaxed text-fg-2">На TextCourses вы:<br />• сразу пишете код на Python,<br />• разбираете реальные кейсы и запускаете CI/CD в GitHub.</p><p className="mt-5 max-w-prose leading-relaxed text-fg-2"><strong>Итог</strong> — понимание механик и 2 рабочих проекта в портфолио.</p></div><div className="border-l-2 border-accent pl-6"><h2 className="font-display text-2xl font-bold leading-tight text-fg md:text-3xl">TextCourses — это практические инструкции от действующего инженера вместо бесконечных видео</h2><p className="mt-5 max-w-prose leading-relaxed text-fg-2">Привет, <em>я Николай — Fullstack QA–инженер и ментор. И автор проекта TextCourses.</em> Его история началась, когда я лично разработал текстовое руководство для инженеров собственного отдела. Сотрудники приходили без опыта и совершали много типичных ошибок, а на пересмотр видеолекций уходили часы.</p><p className="mt-5 max-w-prose leading-relaxed text-fg-2">Я собрал пошаговые инструкции без воды: поиск через Ctrl+F, практика на Python/pytest и личный разбор кода. Этот метод позволил быстро вырастить сильных автоматизаторов прямо внутри команды.</p></div></div></section><section id="practice" className="py-16 md:py-24"><div className="mx-auto max-w-7xl px-6 md:px-8"><p className="font-mono text-sm text-accent">// WORKING_ARTIFACTS</p><h2 className="mt-4 max-w-3xl font-display text-3xl font-bold leading-tight text-fg md:text-4xl">Вместо нудной видеотеории — навыки, которые не стыдно показать</h2><div className="mt-10 grid gap-px border border-border bg-border md:grid-cols-2"><article className="min-w-0 bg-bg p-6 md:p-8"><Code2 className="size-6 text-accent" /><h3 className="mt-6 font-display text-xl font-bold text-fg">Портфолио и собеседование</h3><p className="mt-3 break-words leading-relaxed text-fg-2">Упаковка резюме и подготовка к собеседованиям на актуальном стеке 2026 года — учитесь аргументированно объяснять технические решения, а не просто копировать код.</p></article><article className="min-w-0 bg-bg p-6 md:p-8"><Terminal className="size-6 text-accent" /><h3 className="mt-6 font-display text-xl font-bold text-fg">Личный разбор кода</h3><p className="mt-3 break-words leading-relaxed text-fg-2">Личная проверка кода автором с 10-летним опытом: получаете разбор финального проекта вместо автопроверки ботами.</p></article><article className="min-w-0 bg-bg p-6 md:p-8"><span className="font-mono text-xl text-accent">01</span><h3 className="mt-6 font-display text-xl font-bold text-fg">Библиотека рабочих решений</h3><p className="mt-3 break-words leading-relaxed text-fg-2">Переиспользуемая библиотека шаблонов и готовых скриптов для рабочих задач.</p></article><article className="min-w-0 bg-bg p-6 md:p-8"><span className="font-mono text-xl text-accent">24/7</span><h3 className="mt-6 font-display text-xl font-bold text-fg">Помощь ассистента и сообщество</h3><p className="mt-3 break-words leading-relaxed text-fg-2">AI-ассистент Курсик 24/7 для быстрых ответов по коду и закрытое сообщество учеников.</p></article></div><p className="mx-auto mt-10 max-w-3xl border-y border-accent/40 px-4 py-5 text-center text-xl font-semibold leading-relaxed text-fg md:text-2xl">Ниже — тест на 1 минуту. 4 вопроса, чтобы собрать материал именно под вас.</p></div></section><Quiz /></main><footer id="privacy" className="border-t border-border bg-surface py-10"><div className="mx-auto flex max-w-7xl flex-col justify-between gap-5 px-6 text-sm text-muted md:flex-row md:px-8"><div><p className="font-display text-lg font-bold text-fg">Text<span className="text-accent">Courses</span></p><p className="mt-2">Авторские текстовые курсы по QA-автоматизации и ручному тестированию</p></div><div className="flex flex-col items-start gap-2 md:items-end"><a href="#top" className="inline-flex min-h-[44px] items-center text-accent underline underline-offset-4 hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">Наверх</a><Link to="/privacy" className="inline-flex min-h-[44px] items-center text-accent underline underline-offset-4 hover:text-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring">Политика конфиденциальности</Link></div></div></footer></div></MotionPolicyProvider> }
