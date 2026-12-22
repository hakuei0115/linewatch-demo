<script setup lang="ts">
defineProps<{ stage: string }>()
</script>
<template>
  <svg
    viewBox="0 0 306 158"
    role="img"
    :aria-label="stage + '工位結構示意'"
    class="machine"
  >
    <defs>
      <pattern id="draft" width="16" height="16" patternUnits="userSpaceOnUse">
        <path
          d="M16 0H0V16"
          fill="none"
          stroke="#66a498"
          opacity=".2"
          stroke-width=".7"
        />
      </pattern>
    </defs>
    <rect width="306" height="158" fill="url(#draft)" />
    <g stroke-linejoin="round" stroke-width="1.5" stroke="#a2d3bd">
      <path d="m24 87 168-54 89 40-170 57z" fill="#426961" />
      <path d="m24 87 87 43v10l-87-43z" fill="#264a45" />
      <path d="m111 130 170-57v10l-170 57z" fill="#30554c" />
      <path
        d="M40 103v13l8 4v-13m73 30v10l8-3v-10m132-46v12l7-3V85"
        fill="#618d75"
      />
      <path d="m48 82 141-46 69 32-145 48z" fill="#213e3b" />
      <path d="m66 80 128-40 42 20-129 42z" fill="#a9c8ad" />
      <g v-if="stage === '折線成形'">
        <path
          d="m91 78 9-30 15-5 8 29-13 5-4-17-5 20zM157 108l8-33 16-5 8 28-13 5-4-17-5 20z"
          fill="#729c88"
        />
        <path
          d="M102 49q-1-11 9-11l65 30-9 18-63-30q-5-1-2-7z"
          fill="#afcead"
        />
        <ellipse
          cx="171"
          cy="77"
          rx="8"
          ry="11"
          fill="#517a6b"
          transform="rotate(27 171 77)"
        />
        <path
          d="m127 65 7-30 11-4 10 27m33 36 8-33 10-4 10 28"
          fill="#7da18d"
        />
        <path
          d="M135 37q-2-12 10-12l60 28-8 19-60-28q-5-2-2-7z"
          fill="#d2ddba"
        />
        <ellipse
          cx="201"
          cy="62"
          rx="8"
          ry="11"
          fill="#517a6b"
          transform="rotate(27 201 62)"
        />
      </g>
      <g v-else-if="stage === '定距送料'">
        <path d="M86 63q-9-29 19-36l70 32-17 46z" fill="#bfd3ac" />
        <ellipse
          cx="166"
          cy="81"
          rx="21"
          ry="28"
          fill="#779e88"
          transform="rotate(25 166 81)"
        />
        <ellipse cx="166" cy="81" rx="7" ry="10" fill="#244c44" />
      </g>
      <g v-else>
        <path d="m92 61 59-20 49 23-59 20z" fill="#e3dcb2" />
        <path
          d="m92 61 49 23v14L92 75zm49 23 59-20v13l-59 21z"
          fill="#719b85"
        />
        <path
          d="M101 61V33l50-17 40 19v28l-9 3V42l-31-15-41 14v18z"
          fill="#99b59a"
        />
      </g>
    </g>
    <g stroke="#e8bd7a" stroke-width="1" fill="none">
      <path d="m196 49 31-27h47" />
      <circle cx="196" cy="49" r="3" />
    </g>
    <text x="232" y="18" font-size="9" font-family="monospace" fill="#e8bd7a">
      LOAD
    </text>
  </svg>
</template>
