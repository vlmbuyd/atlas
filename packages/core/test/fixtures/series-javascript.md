---
title: JavaScript 기본기
description: 스코프와 호이스팅에서 출발해 실행 컨텍스트, 클로저, 프로토타입을 거쳐 이벤트 루프와 async/await까지. 코드가 실행되는 순서를 내 말로 설명하는 것이 목표였습니다.
kind: study
motif: braces
color: ochre
order: 1
status: done
period: { from: '2026-03', to: '2026-09' }
maps:
  - { title: 실행 컨텍스트 컨셉맵, note: 실행 컨텍스트가 만들어지고 사라지는 과정을 개념 사이의 관계로 그렸습니다., id: execution-context }
  - { title: 실행 컨텍스트의 변화, note: 전역 코드 평가부터 getUser가 실행을 마칠 때까지 콜 스택과 렉시컬 환경의 변화를 25단계로 따라갑니다., id: execution-steps }
chapters:
  - title: '코드가 실행되는 환경'
    orders: [1, 2, 4, 5]
    art: scopes
    note: '스코프와 호이스팅에서 출발해 실행 컨텍스트와 클로저까지, 코드가 어떤 환경에서 실행되는지 따라갔습니다.'
  - title: '객체와 프로토타입'
    orders: [3, 6]
    art: chain
    note: '프로퍼티 어트리뷰트로 객체를 들여다보고, 프로토타입 체인으로 상속이 이어지는 방식을 정리했습니다.'
  - title: '비동기'
    from: 7
    to: 9
    art: loop
    note: '콜 스택과 이벤트 루프, 프로미스를 거쳐 async/await까지 제어권이 어디로 넘어가는지 다시 읽었습니다.'
book:
  title: '모던 자바스크립트 Deep Dive'
  author: '이웅모'
  publisher: '위키북스'
  href: 'https://wikibook.co.kr/mjs/'
---

모던 자바스크립트 딥다이브를 교재로 우아한테크코스 JS/TS 스터디를 하며 쓴 노트입니다. 주마다 한 주제를 맡아 정리하고, 모르는 부분은 질문으로 먼저 적은 뒤 답을 고쳐 가며 공부했습니다.

- **1부, 식별자와 스코프**: 스코프, 호이스팅, 프로퍼티 어트리뷰트
- **2부, 실행의 원리**: 실행 컨텍스트, 클로저, 프로토타입
- **3부, 비동기**: 힙과 콜 스택, 이벤트 루프, Promise와 async/await

실행 컨텍스트 파트는 퀴즈 웹앱으로 만들어 테크살롱에서 발표했습니다.
