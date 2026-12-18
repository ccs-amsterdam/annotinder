---
title: A simple study with a public link
order: 2
---

## The same study, with a public link {#crowd-start}

<!-- page: Design, state: topic, select: topic, mark: tree -->

This tutorial starts with the design of the first one: the same units, the unit block, how the unit looks and the topic question. To start from it, open the first study's menu in the studies list, choose **Copy…** with its design and units, and choose **A crowd**.

Here the headlines are coded by many people who each code a few. They are a crowd: they come by the link, without signing in.

## Coders are participants too {#crowd-age}

<!-- page: Design, state: crowd-age, select: age, mark: tree -->

When anyone with the link can take part, coders are often also the participants of your study. So you can ask them survey questions.

- In the unit block's menu, under **New block below**, use the ↑ next to **Coder block** (insert above), then add a **Survey question** from its menu (**Add inside**): here, their age.
- A survey question, in a coder block, is asked once per coder.

## A crowd {#crowd}

<!-- page: Settings, state: crowd, mark: who-codes -->

When you make (or copy) the study, choose **A crowd** as who the coders are.

- Everyone starts from one link. You can share it yourself, or have a panel company invite many coders at once.
- A panel's link can carry a participant id: in the setup on the **Coders** page, under **How do coders take part?**, choose **Individual links with a participant id**.

## Unit groups {#crowd-groups}

<!-- page: Coders, state: crowd-groups, mark: unit-groups -->

A crowd's coders can each get a group of the units: answer **Assign coders to unit groups?** with **Yes**, in the setup on the **Coders** page.

- **Assign groups…** (**Reassign groups…** once there are groups): **Divide the units into groups**, or **Make them from a column of the units**.
- Here: the group set **half**, with groups `a` and `b`. Each coder gets a group at their first unit block, the one with the fewest coders first, and codes its units.
- The design can read a coder's group: `$coder.groups.half`. More in [Unit groups](coders-and-progress.md#unit-groups).

## Units that still need coders {#crowd-queue}

<!-- page: Coders, state: crowd-queue, mark: divide-numbers -->

When many coders each code a few units, set **How are units divided?** to **Automatically divide units**, in the setup on the **Coders** page.

- Then recruit coders. Each new coder gets units that still need coders.
- This codes many units with little work: you never divide units yourself.
- In the same dialog, set how many coders each unit gets, at least and at most: here 3 to 5. Every unit gets 3 first; then coders get units up to 5. You can change this while the study runs.
- **Units in a batch** decides what you have if you stop early. Empty, every unit gets its first coder before any gets a second (the least bias). With a batch, units are done along the way. Here: batches of 4.

## No sign-in {#crowd-anonymous}

<!-- page: Coding, state: crowd-deployed -->

A crowd's coders don't sign in: they open the link and start right away.

- Their session is anonymous, and lives on the device they use.
- Someone who gets hold of their link can't see their answers: the link starts a new session.

## Recruiting {#crowd-recruit}

<!-- page: Coders, state: crowd-deployed, mark: study-link -->

The top of the **Coders** page has the study's link. Share it, or give it to whoever recruits your participants.

- **Recruiter page**, next to the link, gives a recruiter, such as a panel company, a page with what they need: the link with its URL parameters, where participants go at the end, and how many started and finished.
- It shows no answers and nothing about who the participants are. Anyone with its address can open it.

## Another device {#crowd-continue}

<!-- page: Continue, state: crowd-deployed -->

To continue on another device, a coder opens **Continue on another device** (top right on the coding screen), or **Stop for now** in their menu.

- The continue link (or its QR code) opens their session there.
- They see which devices have their session, and can remove one.

## The end of the study {#crowd-finished}

<!-- page: Finished, state: crowd-deployed -->

When a coder finishes, they can change their answers for a while; then their answers are locked.

- The first deploy asks how long: for a crowd it recommends three hours. You can change it in the study's settings.
- This protects coders on a shared device, and you know when the data is final.

## Following progress {#crowd-progress}

<!-- page: Overview, state: crowd-coded -->

The **Overview** page shows how the study is going: coders who started, units finished, and answers per day.
