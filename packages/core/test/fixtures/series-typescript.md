---
title: 이펙티브 타입스크립트
description: 타입 추론의 원리부터 타입 설계까지. 타입스크립트가 보장하는 범위를 아이템마다 토론한 기록입니다.
kind: study
motif: cubes
color: blue
order: 2
status: done
period: { from: '2026-07', to: '2026-10' }
maps:
  - { title: 타입 추론 컨셉맵, note: tsc가 타입을 추론하고 넓히고 좁히는 과정을 단계별로 그렸습니다., id: type-inference }
chapters:
  - title: '1장 타입스크립트 알아보기'
    from: 1
    to: 5
    art: compile
    note: '타입스크립트와 자바스크립트의 관계를 짚고, 타입 체크가 어디까지 보장하는지 토론했습니다.'
  - title: '2장 타입 시스템'
    from: 6
    to: 17
    art: venn
    note: '타입 공간과 값 공간을 나눠 보고, readonly와 함수 표현식으로 타입을 다루는 법을 익혔습니다.'
  - title: '3장 타입 추론과 제어 흐름'
    from: 18
    to: 28
    art: narrow
    note: '타입이 넓혀지고 좁혀지는 과정을 따라가며, 언제 추론에 맡기고 언제 명시할지 기준을 세웠습니다.'
  - title: '4장 타입 설계'
    from: 29
    to: 42
    art: blueprint
    note: '유효한 상태만 표현하는 타입을 목표로, 타입을 먼저 설계하는 연습을 했습니다.'
thread:
  file: effective-typescript
  title: 질문과 답변으로 이어 간 토론
  note: 매주 각자 질문을 올리고 서로의 질문에 답을 달았습니다. 타입스크립트가 어디까지 보장하고 어디서부터는 개발자의 몫인지, 안전성과 유연성 사이에서 무엇을 골라야 하는지를 두고 치열하게 따졌습니다. 카드를 누르면 질문과 제 답변을 나란히 볼 수 있습니다.
  repo: woowacourse-study/2026-effective-typescript-study
  topics:
    - { id: scope, title: 타입스크립트가 보장하는 범위 }
    - { id: safety, title: 안전성과 유연성 사이 }
    - { id: design, title: 요구사항을 타입으로 설계하기 }
book:
  title: '이펙티브 타입스크립트 2판'
  author: '댄 밴더캄'
  publisher: '인사이트'
  href: 'https://product.kyobobook.co.kr/detail/S000218789214'
---

이펙티브 타입스크립트 스터디를 하며 질문 7개를 올리고 19개에 답했습니다. tsc가 타입을 추론하고, 넓히고, 좁히는 과정을 컨셉맵으로 직접 그렸습니다.
