<script setup lang="ts">
import { computed, ref } from 'vue';
import { groupSections, type IntroSection, type TabIntro } from '../intro';

const props = defineProps<{ intro: TabIntro }>();

const slides = computed<IntroSection[][]>(() =>
  groupSections(props.intro.sections)
);
const slideIndex = ref<number>(0);
const lastIndex = computed<number>(() => slides.value.length - 1);
const currentSlide = computed<IntroSection[]>(
  () => slides.value[slideIndex.value] ?? []
);

function goTo(index: number): void {
  slideIndex.value = Math.min(Math.max(index, 0), lastIndex.value);
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === 'ArrowLeft') goTo(slideIndex.value - 1);
  else if (event.key === 'ArrowRight') goTo(slideIndex.value + 1);
}

const arrowClass: string =
  'inline-flex size-9 items-center justify-center rounded-full border border-slate-300 text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800';
</script>

<template>
  <div
    class="max-w-3xl space-y-4 text-sm text-slate-700 dark:text-slate-300"
    role="group"
    aria-roledescription="carousel"
    :aria-label="`${intro.title} introduction`"
    @keydown="onKeyDown"
  >
    <p class="text-base">{{ intro.lead }}</p>
    <div
      class="min-h-56 space-y-4"
      role="group"
      aria-roledescription="slide"
      :aria-label="`${slideIndex + 1} of ${slides.length}`"
      aria-live="polite"
    >
      <section v-for="section in currentSlide" :key="section.heading">
        <h3
          class="mb-1 text-sm font-semibold text-brand-700 dark:text-brand-200"
        >
          {{ section.heading }}
        </h3>
        <ul class="list-disc space-y-1 pl-5 marker:text-brand-400">
          <li v-for="item in section.items" :key="item">{{ item }}</li>
        </ul>
      </section>
    </div>
    <div
      v-if="slides.length > 1"
      class="flex items-center justify-between border-t border-slate-200 pt-3 dark:border-slate-700"
    >
      <button
        type="button"
        :class="arrowClass"
        aria-label="Previous"
        :disabled="slideIndex === 0"
        @click="goTo(slideIndex - 1)"
      >
        <span aria-hidden="true">&larr;</span>
      </button>
      <div class="flex items-center gap-2">
        <button
          v-for="(slide, index) in slides"
          :key="slide[0]?.heading ?? index"
          type="button"
          :aria-label="`Go to slide ${index + 1} of ${slides.length}`"
          :aria-current="index === slideIndex ? 'true' : undefined"
          class="size-2.5 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500"
          :class="
            index === slideIndex
              ? 'bg-brand-600 dark:bg-brand-300'
              : 'bg-slate-300 hover:bg-slate-400 dark:bg-slate-600 dark:hover:bg-slate-500'
          "
          @click="goTo(index)"
        />
      </div>
      <button
        type="button"
        :class="arrowClass"
        aria-label="Next"
        :disabled="slideIndex === lastIndex"
        @click="goTo(slideIndex + 1)"
      >
        <span aria-hidden="true">&rarr;</span>
      </button>
    </div>
  </div>
</template>
