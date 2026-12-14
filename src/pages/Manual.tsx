import { createMemo, createSignal, For, Show, type Component } from 'solid-js';
import { useAuth } from '~/auth';
import { IconPrinter } from '~/components/icons';
import { Button } from '~/components/ui/button';
import { useI18n } from '~/i18n';
import { visibleLessons } from './manual/course';
import { lessons as en } from './manual/en';
import { lessons as id } from './manual/id';

export const Manual: Component = () => {
  const auth = useAuth();
  const { locale, t } = useI18n();
  const ids = createMemo(() => visibleLessons(auth.hasPermission));
  const lessons = createMemo(() => locale() === 'id' ? id : en);

  return (
    <article class="operator-manual" lang={locale()} aria-labelledby="manual-title">
      <div class="manual-heading">
        <div>
          <h1 id="manual-title">{t('nav.manual')}</h1>
          <p class="manual-brand">Warehouse Barcode</p>
        </div>
        <Button
          type="button"
          variant="outline"
          class="no-print h-auto min-h-10 max-w-full whitespace-normal text-left"
          onClick={() => window.print()}
        >
          <IconPrinter aria-hidden="true" />
          {t('manual.print')}
        </Button>
      </div>
      <p>{t('manual.introduction')}</p>
      <div class="manual-safety">
        <p><strong>{t('manual.safetyTitle')}</strong></p>
        <p>{t('manual.safetyNote')}</p>
      </div>

      <nav class="manual-contents no-print" aria-labelledby="contents">
        <h2 id="contents" tabindex={-1}>{t('manual.contents')}</h2>
        <ol>
          <For each={ids()}>
            {(lessonId) => (
              <li><a href={`#${lessonId}`} target="_self">{lessons()[lessonId].title}</a></li>
            )}
          </For>
        </ol>
      </nav>

      <For each={ids()}>
        {(lessonId, index) => {
          const lesson = () => lessons()[lessonId];
          const [open, setOpen] = createSignal(false);
          const answerId = `manual-answer-${lessonId}`;

          return (
            <section class="manual-lesson" aria-labelledby={lessonId}>
              <h2 id={lessonId} tabindex={-1}>{index() + 1}. {lesson().title}</h2>
              <p><strong>{t('manual.goal')}:</strong> {lesson().goal}</p>
              <p><strong>{t('manual.prerequisites')}:</strong> {lesson().prerequisites}</p>
              <h3>{t('manual.steps')}</h3>
              <ol class="manual-steps">
                <For each={lesson().steps}>{(step) => <li>{step}</li>}</For>
              </ol>
              <figure>
                <img
                  src={lesson().image}
                  width={lesson().width}
                  height={lesson().height}
                  alt={lesson().alt}
                  loading="eager"
                />
                <figcaption>
                  {lesson().caption}{' '}
                  <a
                    class="no-print"
                    href={lesson().image}
                    target="_blank"
                    rel="noopener"
                    title={t('manual.openNewTab')}
                    aria-label={`${t('manual.fullSize')}: ${lesson().title} (${t('manual.openNewTab')})`}
                  >
                    {t('manual.fullSize')}
                  </a>
                </figcaption>
              </figure>
              <p><strong>{t('manual.success')}:</strong> {lesson().success}</p>
              <p><strong>{t('manual.recovery')}:</strong> {lesson().recovery}</p>
              <h3>{t('manual.exercise')}</h3>
              <p>{lesson().question}</p>
              <div class="manual-answer no-print">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  aria-expanded={open() ? 'true' : 'false'}
                  aria-controls={answerId}
                  onClick={() => setOpen((shown) => !shown)}
                >
                  {open() ? t('manual.hideAnswer') : t('manual.showAnswer')}
                </Button>
                <div id={answerId}>
                  <Show when={open()}><p>{lesson().answer}</p></Show>
                </div>
              </div>
              <a class="manual-back no-print" href="#contents" target="_self">{t('manual.backToContents')}</a>
            </section>
          );
        }}
      </For>

      <section class="manual-answer-key" aria-labelledby="manual-answer-key">
        <h2 id="manual-answer-key">{t('manual.answerKey')}</h2>
        <ol>
          <For each={ids()}>
            {(lessonId) => (
              <li>
                <h3>{lessons()[lessonId].title}</h3>
                <p>{lessons()[lessonId].answer}</p>
              </li>
            )}
          </For>
        </ol>
      </section>
    </article>
  );
};
