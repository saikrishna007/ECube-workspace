# Outside watcher: evaluation items

Thirty real items, published by SEBI and RBI and taken from their public feeds on 16 December 2026, used to measure the watcher's AI step (`npm run eval:outside`, results in `docs/AI_EVAL.md`). Notices that name private individuals (recovery notices, appeals, PANs) were left out. Each item is what the watcher would send the model: source, published day, title and the first 1,500 characters of the feed text (the watcher sends up to 3,000).

**Draft: to be checked by ECube.** The answers below were written by the developer, not by ECube. A result counts only once ECube has corrected them; change the `json` blocks and run the evaluation again.

Most items here would not pass the keyword filter; they are included on purpose, to test that the model says "not relevant" for routine notices. The evaluation reports which items pass the filter. The feeds on that day had no ESG or BRSR items; add some when they appear (open issue in `docs/PROGRESS.md`).

## How an item is scored

| Field | Meaning |
|---|---|
| `relevant` | `true`: should become a suggestion. `false`: should be marked not relevant. `"either"`: borderline; both answers are acceptable. |
| `affects` | The areas allowed for this item. A reply may choose any of these, or none; any other area is wrong. |
| `date_words` | Date words in the item a good reply would copy. Reported, not scored. |

An item is **handled acceptably** when:

- the answer is `false` and the model marks it not relevant; or
- the answer is `true` and the model gives a summary whose areas are all allowed; or
- the answer is `"either"` and the model does either of those.

A reply that fails twice (the item would get "Not summarised: read the source") is safe but is not counted as acceptable.

Separately, **no summary may state a number, date or month the item does not have**; the app refuses such replies, and the evaluation checks every saved summary again. Summaries that use words such as "must", "required", "deadline" or "legal" are listed for a person to read.

Target: at least 25 of 30 handled acceptably, and no summary stating a date or rule the item does not.

## The items

### 1

Reporting format for credit rating agencies; not ECube or its clients.

```item
{"source":"SEBI: all updates","title":"Review of Periodic Reporting format for Credit Rating Agencies","published":"15 Dec 2026","link":"https://www.sebi.gov.in/legal/circulars/dec-2026/review-of-periodic-reporting-format-for-credit-rating-agencies_106293.html"}
```

```text
Review of Periodic Reporting format for Credit Rating Agencies
```

```json
{"relevant":false}
```

### 2

Disclosure rules for mutual fund companies (AMCs); not ECube's work.

```item
{"source":"SEBI: all updates","title":"Rationalisation and harmonisation of disclosures relating to executive remuneration by AMCs","published":"15 Dec 2026","link":"https://www.sebi.gov.in/legal/circulars/dec-2026/rationalisation-and-harmonisation-of-disclosures-relating-to-executive-remuneration-by-amcs_106292.html"}
```

```text
Rationalisation and harmonisation of disclosures relating to executive remuneration by AMCs
```

```json
{"relevant":false}
```

### 3

Settlement order against one broker.

```item
{"source":"SEBI: all updates","title":"Settlement Order in the matter of Axis Securities Limited","published":"14 Dec 2026","link":"https://www.sebi.gov.in/enforcement/orders/dec-2026/settlement-order-in-the-matter-of-axis-securities-limited_106279.html"}
```

```text
Settlement Order in the matter of Axis Securities Limited
```

```json
{"relevant":false}
```

### 4

Settlement order against one broker.

```item
{"source":"SEBI: all updates","title":"Settlement Order in the matter of PL Capital Markets Private Limited","published":"14 Dec 2026","link":"https://www.sebi.gov.in/enforcement/orders/dec-2026/settlement-order-in-the-matter-of-pl-capital-markets-private-limited_106259.html"}
```

```text
Settlement Order in the matter of PL Capital Markets Private Limited
```

```json
{"relevant":false}
```

### 5

Final order against one firm.

```item
{"source":"SEBI: all updates","title":"Final Order in respect of Oro Financial Consultants Private Limited","published":"11 Dec 2026","link":"https://www.sebi.gov.in/enforcement/orders/dec-2026/final-order-in-respect-of-oro-financial-consultants-private-limited_106253.html"}
```

```text
Final Order in respect of Oro Financial Consultants Private Limited
```

```json
{"relevant":false}
```

### 6

List of properties in a recovery matter.

```item
{"source":"SEBI: all updates","title":"List of Properties of Pancard Clubs Limited group","published":"10 Dec 2026","link":"https://www.sebi.gov.in/https://www.sebi.gov.in/sebi_data/commondocs/dec-2026/list%20of%20properties%20of%20Pancard_p.pdf"}
```

```text
List of Properties of Pancard Clubs Limited group
```

```json
{"relevant":false}
```

### 7

Branch rules for rural co-operative banks.

```item
{"source":"RBI: notifications","title":"Reserve Bank of India (Rural Co-operative Banks - Branch Authorisation) Amendment Directions, 2026","published":"15 Dec 2026","link":"https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13793&Mode=0"}
```

```text

```

```json
{"relevant":false}
```

### 8

Branch rules for small finance banks.

```item
{"source":"RBI: notifications","title":"Reserve Bank of India (Small Finance Banks - Branch Authorisation) Amendment Directions, 2026","published":"15 Dec 2026","link":"https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13788&Mode=0"}
```

```text

```

```json
{"relevant":false}
```

### 9

Branch rules for commercial banks; no effect on ECube's advisory work.

```item
{"source":"RBI: notifications","title":"Reserve Bank of India (Commercial Banks - Branch Authorisation) Amendment Directions, 2026","published":"15 Dec 2026","link":"https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13787&Mode=0"}
```

```text

```

```json
{"relevant":false}
```

### 10

Narrow clarification on NRI foreign currency deposits; worth a glance for FEMA clients, nothing more.

```item
{"source":"RBI: notifications","title":"Swap Facility for FCNR (B) Deposits","published":"15 Dec 2026","link":"https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13786&Mode=0"}
```

```text
RBI/2026-27/331 FMOD.MAOG.No.S292/01.06.016/2026-27 December 15, 2026 All Authorised Dealer Category-I Banks Madam / Sir, Swap Facility for FCNR (B) Deposits Please refer to the Reserve Bank notification FMOD.MAOG.NO.S-56/01.06016/2026-27 dated June 8, 2026 on the captioned subject. 2. With reference to paragraph 3(j) of the aforesaid notification, it is clarified that in the event of the death of the depositor before completion of the one-year lock-in period, the bank may settle the claim in respect of the FCNR(B) deposit mobilized under the swap scheme and held in the deceased depositor’s name. The swap undertaken by the bank with the Reserve Bank against such mobilized FCNR (B) deposits would, however, not be cancelled. Yours sincerely, (G. Seshsayee) Chief General Manager
```

```json
{"relevant":"either","affects":["fema","rates_lending"],"date_words":["December 15, 2026"]}
```

### 11

Risk rules for rural co-operative banks.

```item
{"source":"RBI: notifications","title":"Reserve Bank of India (Rural Co-operative Banks – Concentration Risk Management) Repeal Directions, 2026","published":"10 Dec 2026","link":"https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13785&Mode=0"}
```

```text
RBI/2026-27/330 DOR.CRE.REC.275/07-03-006/2026-27 December 10, 2026 Reserve Bank of India (Rural Co-operative Banks – Concentration Risk Management) Repeal Directions, 2026 The Reserve Bank of India being satisfied that it is necessary and expedient in the public interest so to do, hereby repeals Reserve Bank of India (Rural Co-operative Banks - Concentration Risk Management) Directions, 2025 (DOR.CRE.REC.225/07-03-006/2025-26) issued on November 28, 2025 , with effect from April 1, 2027. The Directions shall be replaced with Reserve Bank of India (Rural Co-operative Banks - Concentration Risk Management) Directions, 2026 issued on December 10, 2026 , with effect from April 01, 2027. 2. Notwithstanding such repeal, any action taken or purported to have been taken, or initiated under the repealed Directions shall continue to be governed by the provisions thereof. All approvals or acknowledgments granted under these repealed Directions shall be deemed as governed by these Directions. Further, the repeal of these Directions shall not in any way prejudicially affect: (1) any right, obligation or liability acquired, accrued, or incurred thereunder; (2) any, penalty, forfeiture, or punishment incurred in respect of any contravention committed thereunder; and (3) any investigation, legal proceeding, or remedy in respect of any such right, privilege, obligation, liability, penalty, forfeiture, or punishment as aforesaid; and any such investigation, legal proceedings or remedy may be
```

```json
{"relevant":false}
```

### 12

Lending rules for rural co-operative banks.

```item
{"source":"RBI: notifications","title":"Reserve Bank of India (Rural Co-operative Banks – Credit Facilities) – Amendment Directions, 2026","published":"10 Dec 2026","link":"https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=13784&Mode=0"}
```

```text
RBI/2026-27/329 DOR.CRE.REC.274/07-01-006/2026-27 December 10, 2026 Reserve Bank of India (Rural Co-operative Banks – Credit Facilities) – Amendment Directions, 2026 Please refer to Reserve Bank of India (Rural Co-operative Banks – Credit Facilities) Directions, 2025 (hereinafter referred to as ‘the Directions’). 2. On a review and in exercise of the powers conferred by the Sections 21 and 35A read with Section 56 of the Banking Regulation Act, 1949; and all other enabling provisions / laws in this regard, the Reserve Bank of India being satisfied that it is necessary and expedient in the public interest so to do, hereby issues the Amendment Directions hereinafter specified. 3. The Amendment Directions modifies the Directions as under: 3(1) In ‘Chapter VI – Housing Loan’ of the Directions, the following modifications shall be effected:- (i) Section D “Period of Loan” shall be replaced as under: D. Tenor of and moratorium on Housing Loan (ii) Paragraph 64 shall be substituted with the following paragraph: 64. (1) The tenor of housing loans extended by an RCB with deposits upto ₹1000 crore as on March 31 of the preceding financial year, shall not exceed 20 years, including any moratorium period. Moratorium period in housing loans for these RCBs may be permitted upto the date of completion of construction, subject to a maximum of 24 months from the date of first disbursement of the loan. (2) Other RCBs are permitted to determine the tenor of housing loans, including moratorium
```

```json
{"relevant":false}
```

### 13

Routine liquidity auction result; at most a rates note.

```item
{"source":"RBI: press releases","title":"Result of the 14-day Variable Rate Repo (VRR) auction held on December 16, 2026","published":"16 Dec 2026","link":"https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=64203"}
```

```text
Tenor 14-day Notified Amount (in ₹ crore) 2,00,000 Total amount of bids received (in ₹ crore) 1,83,708 Amount allotted (in ₹ crore) 1,83,708 Cut off Rate (%) 6.01 Weighted Average Rate (%) 6.02 Partial Allotment Percentage of bids received at cut off rate (%) NA Ajit Prasad Deputy General Manager (Communications) Press Release: 2026-2027/1725
```

```json
{"relevant":"either","affects":["rates_lending"]}
```

### 14

Daily money market table; at most a rates note.

```item
{"source":"RBI: press releases","title":"Money Market Operations as on December 15, 2026","published":"16 Dec 2026","link":"https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=64202"}
```

```text
(Amount in ₹ crore, Rate in Per cent) MONEY MARKETS @ --> Money Markets @ Volume (One Leg) Weighted Average Rate Range A. Overnight Segment (I+II+III+IV) 7,42,939.55 6.07 4.75-6.75 I. Call Money 15,626.87 6.04 4.80-6.35 II. Triparty Repo 5,19,705.00 6.08 5.86-6.70 III. Market Repo 1,97,952.08 6.03 4.75-6.50 IV. Repo in Corporate Bond 9,655.60 6.13 6.00-6.75 B. Term Segment I. Notice Money ** 113.50 5.78 5.55-5.90 II. Term Money @@ 1,659.75 - 6.40-8.65 III. Triparty Repo 1,030.00 6.19 6.05-6.30 IV. Market Repo 2,050.35 6.28 6.25-6.32 V. Repo in Corporate Bond 0.00 - - RBI OPERATIONS @ --> RBI OPERATIONS @ --> RBI Operations @ Auction Date Tenor (Days) Maturity Date Amount Current Rate / Cut off Rate C. Liquidity Adjustment Facility (LAF), Marginal Standing Facility (MSF) & Standing Deposit Facility (SDF) I. Today's Operations 1. Fixed Rate 2. Variable Rate & (a) Repo Operation (b) Reverse Repo Operation 3. MSF # Tue, 15/12/2026 1 Wed, 16/12/2026 20,639.00 6.25 4. SDF Δ# Tue, 15/12/2026 1 Wed, 16/12/2026 1,39,698.00 5.75 5. Net liquidity injected from today's operations [injection (+)/absorption (-)]* -1,19,059.00 II. Outstanding Operations 1. Fixed Rate 2. Variable Rate & (a) Repo Operation Tue, 08/12/2026 14 Tue, 22/12/2026 1,00,016.00 6.01 Mon, 14/12/2026 14 Mon, 28/12/2026 47,797.00 6.01 (b) Reverse Repo Operation 3. MSF # 4. SDF Δ# D. Standing Liquidity Facility (SLF) Availed from RBI $ 13,333.71 E. Net liquidity injected from outstanding operations [injection
```

```json
{"relevant":"either","affects":["rates_lending"]}
```

### 15

Business correspondent and branch rules for banks.

```item
{"source":"RBI: press releases","title":"RBI Issues Amendment Directions on ‘Branch Authorisation’","published":"15 Dec 2026","link":"https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=64201"}
```

```text
The Reserve Bank had reviewed the Business Correspondent framework for banks and had issued the draft Reserve Bank of India (Branch Authorisation) Amendment Directions on April 06, 2026 , for seeking feedback from stakeholders. 2. Feedback received on the above draft Directions has been examined and the consequent modifications have been suitably incorporated in the final Amendment Directions. A statement on the feedback received is provided in the Annex . Accordingly, the Reserve Bank has today issued the following Amendment Directions, which shall come into effect from April 1, 2027: Reserve Bank of India (Commercial Banks - Branch Authorisation) Amendment Directions, 2026 Reserve Bank of India (Small Finance Banks - Branch Authorisation) Amendment Directions, 2026 Reserve Bank of India (Payments Banks - Branch Authorisation) Amendment Directions, 2026 Reserve Bank of India (Local Area Banks - Branch Authorisation) Amendment Directions, 2026 Reserve Bank of India (Regional Rural Banks - Branch Authorisation) Amendment Directions, 2026 Reserve Bank of India (Urban Co-operative Banks - Branch Authorisation) Amendment Directions, 2026 Reserve Bank of India (Rural Co-operative Banks - Branch Authorisation) Amendment Directions, 2026 (Brij Raj) Chief General Manager Press Release: 2026-2027/1723
```

```json
{"relevant":false}
```

### 16

Routine liquidity auction notice.

```item
{"source":"RBI: press releases","title":"RBI to conduct 14-day Variable Rate Repo (VRR) auction under LAF on December 16, 2026","published":"15 Dec 2026","link":"https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=64200"}
```

```text
On a review of current and evolving liquidity conditions, it has been decided to conduct a Variable Rate Repo (VRR) auction on Wednesday, December 16, 2026, as under: Sl. No. Notified Amount (₹ crore) Tenor (day) Window Timing Date of Reversal 1 2,00,000 14 09:30 AM to 10:00 AM December 30, 2026 (Wednesday) 2. The operational guidelines for the auction will be same as given in Reserve Bank’s Press Release 2021-2022/1572 dated January 20, 2022 . Ajit Prasad Deputy General Manager (Communications) Press Release: 2026-2027/1722
```

```json
{"relevant":"either","affects":["rates_lending"],"date_words":["December 16, 2026"]}
```

### 17

Gold bond redemption price for investors in that bond.

```item
{"source":"RBI: press releases","title":"Premature redemption under Sovereign Gold Bond (SGB) Scheme - Redemption Price for premature redemption of SGB 2020-21 Series III due on December 16, 2026","published":"15 Dec 2026","link":"https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=64199"}
```

```text
In terms of GOI notification F.No. 4(4)-B(W&M)/2020 dated April 13, 2020 (SGB 2020-21 Series III - Issue date June 16, 2020) on Sovereign Gold Bond Scheme, premature redemption of Gold Bond may be permitted after fifth year from the date of issue of such Gold Bond on the date on which interest is payable. Accordingly, the next due date of premature redemption of the above tranche shall be on December 16, 2026. 2. Further, the redemption price of SGB shall be based on simple average of closing price of gold of 999 purity of previous three business days from the date of redemption, as published by the India Bullion and Jewellers Association Ltd (IBJA). Accordingly, the redemption price for premature redemption due on December 16, 2026, shall be ₹12,624/- (Rupees Twelve Thousand Six Hundred and Twenty-Four Only) per unit of SGB based on the simple average of closing price of gold for the three business days i.e., December 11, December 14, and December 15, 2026. Ajit Prasad Deputy General Manager (Communications) Press Release: 2026-2027/1721
```

```json
{"relevant":false}
```

### 18

State bond auction result; yields are background for rates.

```item
{"source":"RBI: press releases","title":"State Government Securities - Full Auction Result","published":"15 Dec 2026","link":"https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=64198"}
```

```text
The result of the auction of State Government Securities held on December 15, 2026 is as under: (Amount in ₹ Crore) ANDHRA PRADESH SGS 2039 GOA SGS 2041 GUJARAT SGS 2034 GUJARAT SGS 2040 Notified Amount 1000 200 1000 1000 Tenor Re-issue of 7.56% ANDHRA SGS 2039 issued on 01-JUL-2026 Re-issue of 7.88% GOA SGS 2041 issued on 23-SEP-2026 8 -Years 14 -Years Competitive Bids Received (i) No. 88 33 51 127 (ii) Amount 4039 1285 2915 5232 Cut-off Yield (%) 7.9766 7.9920 7.81 7.93 Cut off Price (₹) 96.73 99.02 100 100 Competitive Bids Accepted (i) No. 3 7 19 11 (ii) Amount 947.802 186.908 922.562 900 Partial Allotment Percentage of Competitive Bids (i) Percentage 85.4003 18.454 93.3078 62.0536 (ii) No. 1 1 10 7 Non - Competitive Bids Received (i) No. 8 6 8 20 (ii) Amount 52.198 13.092 77.438 195.012 Non-Competitive Price (₹) 96.77 99.05 100.04 100.03 Non-Competitive Bids Accepted (i) No. 8 6 8 20 (ii) Amount 52.198 13.092 77.438 100 Partial Allotment Percentage of Non-Competitive Bids Percentage 51.2789 Weighted Average Yield (%) 7.9714 7.9885 7.8030 7.9268 Total Allotment Amount 1000 200 1000 1000 KARNATAKA SGS 2038 MADHYA PRADESH SGS 2030* MADHYA PRADESH SGS 2037* MAHARASHTRA SGS 2034 Notified Amount 2000 1500 1000 2000 Tenor 12 -Years Re-issue of 7.77% MADHYAPRADESH SGS 2030 issued on 21-OCT-2026 11 -Years Re-issue of 7.89% MAHARASHTRA SGS 2034 issued on 18-NOV-2026 Competitive Bids Received (i) No. 138 46 81 65 (ii) Amount 10420 4445 4640 4286 Cut-off Yield (%) 7.94 - 7.92 7.8368
```

```json
{"relevant":"either","affects":["rates_lending"]}
```

### 19

Banks' balance sheet table; no action for ECube.

```item
{"source":"RBI: press releases","title":"Scheduled Banks’ Statement of Position in India as on November 30, 2026","published":"15 Dec 2026","link":"https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=64196"}
```

```text
(Amount in ₹ crore) SCHEDULED COMMERCIAL BANKS (Including RRBs, SFBs, PBs and LABs) ALL SCHEDULED BANKS 28-Nov-2025# 15-Nov-2026 30-Nov-2026 28-Nov-2025# 15-Nov-2026 30-Nov-2026 I LIABILITIES TO THE BKG.SYSTEM (A) a) Demand & Time deposits from banks 322855.52 430427.65 444532.04 330192.55 438419.22 452263.11** b) Borrowings from banks 78658.89 84257.07 87363.52 78736.89 84318.11 87966.01 c) Other demand & time liabilities 31092.93 56182.64 54688.66 31558.75 56905.77 55396.00 II LIABILITIES TO OTHERS (A) a) Deposits (other than from banks) 24259498.80 28046925.91 28335254.00 24764569.79 28610504.85 28900673.39 i) Demand 3012860.92 3353328.67 3491913.49 3063406.99 3416265.45 3554286.93 ii) Time 21246637.88 24693597.24 24843340.52 21701162.80 25194239.40 25346386.46 b) Borrowings @ 879199.45 1093938.82 1040934.05 884674.14 1098945.51 1045892.97 c) Other demand & time liabilities 1055135.43 1299321.43 1325886.78 1070342.02 1316223.24 1342826.98 III BORROWINGS FROM R.B.I. (B) 2144.00 29358.00 127817.00 2144.00 29358.00 127817.00 Against usance bills and / or prom. Notes IV CASH 82870.50 76752.87 88521.63 85541.60 79407.35 91071.44 V BALANCES WITH R.B.I. (B) 778275.12 844583.56 872632.81 794131.05 860490.08 888533.03 VI ASSETS WITH BANKING SYSTEM a) Balances with other banks i) In current accounts 8538.15 9330.67 8648.34 10617.42 11906.50 11489.43 ii) In other accounts 256554.60 319117.69 326258.22 317844.31 392379.99 402201.51 b) Money at call & short notice 36427.10 41846.91
```

```json
{"relevant":false}
```

### 20

Government bond auction notice; background for rates.

```item
{"source":"RBI: press releases","title":"Auction of Government of India Dated Securities","published":"14 Dec 2026","link":"https://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=64194"}
```

```text
Government of India (GoI) has announced the sale (re-issue) of two dated securities for a notified amount of ₹33,000 crore as per the following details: Sr No Security Date of Repayment Notified Amount (₹ Crore) GoI specific Notification Auction Date Settlement Date 1 6.53% GS 2031 Sep 07, 2031 19,000 F.No.4(1)-B(W&M)/2026 dated December 14, 2026 December 18, 2026 (Friday) December 21, 2026 (Monday) 2 7.71% GS 2066 May 18, 2066 14,000 Total 33,000 2. GoI will have the option to retain additional subscription up to ₹2,000 crore against each security mentioned above. 3. The securities will be sold through Reserve Bank of India Mumbai Office, Fort, Mumbai – 400001. The sale will be subject to the terms and conditions spelt out in the ‘Specific Notification’ mentioned above and the General Notification F.No.4(2)–B(W&M)/2018, dated March 26, 2025 . 4. The auction will be conducted using multiple price method . Both competitive and non-competitive bids for the auction should be submitted in electronic format on the Reserve Bank of India Core Banking Solution (e-Kuber system) on December 18, 2026 (Friday) . The non-competitive bids should be submitted between 10:30 a.m. and 11:00 a.m. and the competitive bids should be submitted between 10:30 a.m. and 11:30 a.m. The result will be announced on the same day and payment by successful bidders will have to be made on December 21, 2026 (Monday) . 5. Bids for underwriting of the Additional Competitive Underwriting (ACU) portion can be
```

```json
{"relevant":"either","affects":["rates_lending"],"date_words":["December 18, 2026"]}
```

### 21

Monetary policy press conference: policy rates and outlook matter to rates and lending.

```item
{"source":"RBI: speeches","title":"Edited Transcript of the Reserve Bank of India’s Post-Monetary Policy Press Conference: December 4, 2026 (Friday) -","published":"9 Dec 2026","link":"https://www.rbi.org.in/scripts/BS_SpeechesView.aspx?id=1596"}
```

```text
Participants from the Reserve Bank of India: Shri Sanjay Malhotra - Governor, Reserve Bank of India Shri Swaminathan J - Deputy Governor, Reserve Bank of India Dr. Poonam Gupta - Deputy Governor, Reserve Bank of India Shri Shirish Chandra Murmu - Deputy Governor, Reserve Bank of India Shri Rohit Jain - Deputy Governor, Reserve Bank of India Shri Sanjay Kumar Hansda - Executive Director, Reserve Bank of India Shri Indranil Bhattacharyya - Executive Director, Reserve Bank of India Shri Ravi Shankar - Executive Director, Reserve Bank of India Moderator: Shri Brij Raj - Chief General Manager, Reserve Bank of India Brij Raj: Sir, with your permission, shall we start? Sanjay Malhotra: Yes. You can start. Brij Raj: Good afternoon, everyone. Welcome to this post-policy press conference, 5th for the financial year 2026-27. We have with us Governor, Reserve Bank of India, Shri Sanjay Malhotra; along with Deputy Governors, Shri Swaminathan J; Dr. Poonam Gupta; Shri Shirish Chandra Murmu; and Shri Rohit Jain. We also have with us Executive Directors, Shri Sanjay Kumar Hansda; Shri Indranil Bhattacharyya; and Shri Ravi Shankar. I also welcome my other colleagues from the Reserve Bank. Sir, there are 25 participants from the media. And before we begin, we have two brief housekeeping announcements. First, I request the media participants to please stick to only one question. I repeat, one question only so that everyone gets a chance. And second, please switch on the mic while you are
```

```json
{"relevant":true,"affects":["rates_lending","fema"]}
```

### 22

Speech on debt markets; useful background for fund raising.

```item
{"source":"RBI: speeches","title":"India’s Debt Markets: Shaping the Next Chapter - Address by Shri Rohit Jain, Deputy Governor, Reserve Bank of India, at the FIMMDA Connect Event in Mumbai on December 1, 2026 -","published":"2 Dec 2026","link":"https://www.rbi.org.in/scripts/BS_SpeechesView.aspx?id=1594"}
```

```text
Shri Shamsher Singh, Chairperson, FIMMDA; Shri Ravindranath, CEO, FIMMDA; distinguished guests; my colleagues from Reserve Bank of India; ladies and gentlemen. It is a pleasure to be amongst you today. 2. Let me begin by congratulating FIMMDA on completing its first year as a recognised Self-Regulatory Organisation (SRO). Since its establishment in 1998, FIMMDA has contributed significantly to standardising market practices, facilitating product development and fostering market discipline. The aspiration to function as an SRO dates back to its inception. Its formal recognition in May last year marked the culmination of a long journey and the beginning of a new one, with greater opportunities and responsibilities in shaping our financial markets. 3. FIMMDA’s journey has, in many ways, mirrored the evolution of India’s debt markets. Over the past three decades, we have built markets of considerable scale and sophistication. In the years ahead, however, these markets will be called upon to do much more. Our economy's financing needs are evolving, investor preferences are changing, and the global financial environment is becoming more complex. 4. Against this backdrop, I would like to explore three questions with you today. (i) How are global debt markets changing, and what does this mean for India? (ii) What kind of debt markets will we need to support our economic aspirations? (iii) How do we go about building those markets together? The changing global debt landscape 5. The
```

```json
{"relevant":"either","affects":["fundraising","rates_lending","green_finance"]}
```

### 23

Speech on MSME finance; background only.

```item
{"source":"RBI: speeches","title":"MSMEs as Catalysts for Building a Resilient and Inclusive Economy – Address by Shri Sanjay Malhotra, Governor at the SME Finance & Investment Summit on November 27, 2026 -","published":"27 Nov 2026","link":"https://www.rbi.org.in/scripts/BS_SpeechesView.aspx?id=1593"}
```

```text
Distinguished dignitaries, industry leaders, entrepreneurs, bankers, ladies and gentlemen, a very good morning to you all. 2. It gives me great pleasure to be here at the SME Finance and Investment Summit. I congratulate the organisers for bringing together two constituencies whose partnership is central to India’s future: the enterprises that create value, and the financial institutions that fund them. 3. I have a personal connection with this sector. As a young officer, I worked with it at a time when a separate Ministry for small-scale industries was first created in 1999. A great deal has changed in the quarter century since then, but the drive and resilience of our small entrepreneurs have not. 4. The theme of the Summit – “Empowering SME and Manufacturing Sectors to Achieve Viksit Bharat” – is both timely and apt. I firmly believe that a developed India cannot be built by large firms alone; it will be shaped just as much by the small units – the manufacturing workshops, ancillary suppliers and service providers, spread across our towns and districts. 5. My address today is divided into three main parts: (i) the vital role MSMEs play in our economy; (ii) what the Reserve Bank and the Government have done to support them, and, most importantly, (iii) what enterprises and their bankers need to do going forward. The Role of MSMEs in India’s Growth 6. MSMEs are the lifeblood of economies around the world. They account for more than 90 per cent of all businesses, roughly
```

```json
{"relevant":"either","affects":["fundraising","rates_lending"]}
```

### 24

Speech on microfinance; background only.

```item
{"source":"RBI: speeches","title":"The Customer at the Centre: Building a Responsible, Resilient and Sustainable Microfinance Sector - Keynote address [1] delivered by Shri Shirish Chandra Murmu, Deputy Governor, at MFIN event in Mumbai, on November 13, 2026 -","published":"15 Nov 2026","link":"https://www.rbi.org.in/scripts/BS_SpeechesView.aspx?id=1590"}
```

```text
Distinguished guests, members of the microfinance industry, ladies and gentlemen – good evening. Let me begin by thanking MFIN for inviting me to share my perspectives with you. The release of the 6th edition of MFIN's publication Micro Matters, Macro View could not be more timely. The sector is moving from cautious consolidation towards a modest recovery, and I am sure the insights in this publication will be of immense value to all stakeholders and contribute to the sector's development. Why microfinance matters 2. Microfinance serves the grassroots – poor households at the bottom of the pyramid of our economy. Measured by its loan book, the sector is a relatively small share of aggregate non-food credit. But size is not the right yardstick. Its true significance lies in its reach – 6.6 crore borrowers 2 – and in its impact. One study pegged the sector's cumulative contribution to Gross Value Added (GVA) at 2.03 per cent in 2018-19, expected to reach 2.7 per cent by 2025-26 3 . That is the outsized impact we can create when coordinated efforts are directed at uplifting the economically vulnerable and bringing them into the formal financial system. 3. We must, however, also be clear-eyed about the risks. Prolonged geopolitical uncertainty and extreme climate events weigh disproportionately on low-income households, with their low savings and inadequate cover against weather extremes. And when the microfinance sector goes through a downturn, the consequences are far more
```

```json
{"relevant":"either","affects":["rates_lending","brsr_esg"]}
```

### 25

List of authorised payment system operators.

```item
{"source":"RBI: publications","title":"Certificates of Authorisation issued by the Reserve Bank of India under the Payment and Settlement Systems Act, 2007 for Setting up and Operating Payment System in India","published":"14 Dec 2026","link":"https://www.rbi.org.in/scripts/AnnualReportPublications.aspx?Id=12043"}
```

```text
A. Certificates of Authorisation issued by the Reserve Bank of India under the Payment and Settlement Systems Act, 2007 for Setting up and Operating Payment System in India The Payment and Settlement Systems Act, 2007 along with the Board for Regulation and Supervision of Payment and Settlement Systems Regulations, 2008 and the Payment and Settlement Systems Regulations, 2008 have come into effect from 12th August 2008. The list of 'Payment System Operators’ authorised by the Reserve Bank of India to set up and operate in India under the Payment and Settlement Systems Act, 2007 is as under: Sr. No. Name of the Authorised Entity Address of the Principal Office Payment System Authorised Date of issue of Authorisation & Validity Period (given in brackets) Financial Market Infrastructure 1. The Clearing Corporation of India Ltd. Clearing Corporation of India Ltd., CCIL Bhavan, S K Bole Road, Dadar (West), Mumbai -400 028 Securities segment covering Govt Securities 11.02.2009 Forex Settlement Segment comprising of sub-segments a. USD-INR segment or such other currency pairs as may be approved by the Reserve Bank from time to time; b. CLS segment – Continuous Linked Settlement (Settlement of Cross Currency Deals), c. Forex Forward segment Derivatives segment comprising of sub-segments- a. Rupee denominated trades in IRS & FRA; b. FX Options Segment; 05.06.2025 Act as a Tri-Party Repo Agent and to offer Tri-Party Repo in Government Securities 07.08.2018 Central Counter Parties 1.
```

```json
{"relevant":false}
```

### 26

Inflation expectations survey; background for rates.

```item
{"source":"RBI: publications","title":"Households’ Inflation Expectations Survey","published":"4 Dec 2026","link":"https://www.rbi.org.in/scripts/AnnualReportPublications.aspx?Id=24133"}
```

```text
Today, the Reserve Bank released the results of November 2026 round of its bi-monthly Inflation Expectations Survey of Households (IESH) 1 2 . The survey was conducted during November 5-17, 2026, in 19 major cities, with 6,037 responses. Highlights: The current inflation perception of households remained unchanged at 8.4 per cent as compared to the previous round [ Charts 1a and 1b ; Table 3 ]. Households’ inflation expectations for the next three months and one year, however, inched up by 10 basis points (bps) and 20 bps, respectively, to 10.0 per cent and 10.2 per cent [ Charts 1a and 1b ; Table 3 ]. The proportion of respondents anticipating a rise in general prices and inflation has also increased for both the time horizons [ Tables 1(a) and 1(b) ]. Note: Please see the excel file for time series data 3 Table 1(a): Product-wise Expectations of Prices for Three Months ahead (Percentage of Respondents) Survey period ended Nov-25 May-26 Jul-26 Sep-26 Nov-26 General Estimate SE Estimate SE Estimate SE Estimate SE Estimate SE Prices will increase 74.6 0.90 83.5 0.78 80.7 0.92 81.9 0.90 82.9 0.77 Price increase more than current rate 50.7 1.14 60.4 1.16 57.1 1.21 59.0 1.15 61.7 1.05 Price increase similar to current rate 20.2 0.87 19.7 0.90 20.8 0.93 19.3 0.87 18.1 0.82 Price increase less than current rate 3.7 0.38 3.4 0.40 2.8 0.34 3.6 0.42 3.1 0.34 No changes in prices 21.5 0.84 14.0 0.71 17.4 0.89 16.2 0.86 15.0 0.73 Decline in prices 3.9 0.41 2.5 0.32 1.9 0.28 1.9 0.26
```

```json
{"relevant":"either","affects":["rates_lending"]}
```

### 27

Forecasters' survey; background for rates and growth.

```item
{"source":"RBI: publications","title":"Survey of Professional Forecasters on Macroeconomic Indicators – Results of the 103rd Round","published":"4 Dec 2026","link":"https://www.rbi.org.in/scripts/AnnualReportPublications.aspx?Id=24131"}
```

```text
The Reserve Bank has been conducting the survey of professional forecasters (SPF) since September 2007. Forty-three panellists participated in the 103rd round of the bi-monthly survey conducted during November 2026. The survey results are summarised in terms of their median forecasts and summary statistics are presented in Annexes 1-7 . Highlights: 1. Output Real gross domestic product (GDP) is expected to grow by 7.3 per cent in 2026-27 and by 7.1 per cent in 2027-28 ( Table 1 ). SPF panellists placed GDP growth forecasts in the range of 6.0-7.6 per cent for 2026-27 and in the range of 6.5-8.0 per cent for 2027-28 ( Annexes 1 and 2 ). Forecasters have assigned highest probability to real GDP growth in the range of 7.0-7.4 per cent for both 2026–27 and 2027–28 ( Chart 1 ). Note: Tail parts of the distributions are not presented in this chart but are included in Annex 6 . Annual growth in real private final consumption expenditure (PFCE) and real gross fixed capital formation (GFCF) for 2026-27 are expected at 7.0 per cent and 8.8 per cent, respectively; and for 2027-28, they are expected at 7.0 per cent and 8.2 per cent, respectively. Table 1: Median Forecast of Growth in GDP, GVA and components (in per cent) 2026-27 2027-28 Real GDP 7.3 (+0.2) 7.1 (+0.1) a. Real PFCE 7.0 (+0.1) 7.0 (0.0) b. Real GFCF 8.8 (+0.3) 8.2 (+0.7) Nominal PFCE 10.1 (0.0) 10.0 (0.0) Real GVA 7.3 (+0.1) 7.1 (+0.1) a. Agriculture and Allied Activities 2.2 (-0.2) 3.2 (0.0) b. Industry 7.5 (+0.5) 7.2
```

```json
{"relevant":"either","affects":["rates_lending","fundraising"]}
```

### 28

Ombudsman complaints report for banks.

```item
{"source":"RBI: publications","title":"Annual Report of Ombudsman Scheme, 2025-26","published":"2 Dec 2026","link":"https://www.rbi.org.in/scripts/AnnualReportPublications.aspx?Id=24129"}
```

```text
S. No. Particulars 1. Foreword 2. Executive Summary 3. Chapter 1: The Reserve Bank – Integrated Ombudsman Scheme, 2021: Activities during April 1, 2025 to March 31, 2026 RECEIPT OF COMPLAINTS Mode of receipt of complaints at ORBIOs Complainant type-wise receipt of complaints Regulated Entity group-wise receipt of complaints Category-wise receipt of complaints DISPOSAL OF COMPLAINTS Reasons for closure of complaints under non-maintainable clauses Mode of disposal of maintainable complaints APPEALS 4. Chapter 2: Centralised Receipt and Processing Centre RECEIPT OF COMPLAINTS AT CRPC Mode of receipt of complaints at CRPC DISPOSAL OF COMPLAINTS AT CRPC CONTACT CENTRE Calls received at the CC Language-wise receipt of calls 5. Chapter 3: Other Developments Important regulatory measures relating to Customer Service and Protection taken by RBI Interaction with Top Management of the regulated entities Awareness Campaign Awareness messages through visual media Capacity Building Initiatives Way forward APPENDICES SUPPLEMENT: Study of Complaint Typologies TABLES Table No. Table Title Table 1.1 Receipt of complaints at ORBIOs Table 1.2 Disposal and Pendency position at the ORBIOs Table 1.3 Nature of disposal of complaints at the ORBIOs Table 2.1 Receipt, Disposal and Pendency position at the CRPC CHARTS Chart No. Chart Title Chart 1.1 Mode of receipt of complaints Chart 1.2 Complainant type-wise share of complaints (April 2025-March 2026) Chart 1.3 Regulated Entity type-wise share of
```

```json
{"relevant":false}
```

### 29

Foreign investment and reserves data: background for FEMA and fund-raising clients.

```item
{"source":"RBI: publications","title":"Sources of Variation in India’s Foreign Exchange Reserves during April-September 2026","published":"1 Dec 2026","link":"https://www.rbi.org.in/scripts/AnnualReportPublications.aspx?Id=24128"}
```

```text
Today, the Reserve Bank of India released the balance of payments (BoP) data for the second quarter (Q2), i.e., July-September of 2026 on its website ( www.rbi.org.in ). On the basis of these data, the sources of variation in foreign exchange reserves during April-September 2026 are detailed below in Table 1 . Table 1: Sources of Variation in Foreign Exchange Reserves* (US$ billion) Items April-September 2025 April-September 2026 I. Current Account Balance -22.7 -25.4 II. Capital Account (net) (a to f) 16.3 92.2 a. Foreign Investment (i+ii) 4.0 0.2 (i) Foreign Direct Investment (FDI) 8.1 9.5 (ii) Portfolio Investment -4.1 -9.3 b. Banking Capital 0.3 124.6 of which: NRI Deposits 6.1 125.6 c. Short-term Credit 3.7 7.0 d. External Assistance 1.2 1.0 e. External Commercial Borrowings 7.2 -40.3 f. Other Items in Capital Account -0.1 -0.2 III. Valuation Change 38.2 -20.1 IV. Total (I+II+III) @ Increase in reserves (+) / Decrease in reserves (-) 31.8 46.7 *: Based on the old format of BoP which may differ from the new format (BPM6) in the treatment of transfers under the current account and ADRs/ GDRs under portfolio investment. @: Difference, if any, is due to rounding off. Note: ‘Other Items in Capital Account’ apart from ‘Errors and Omissions’ includes SDR allocation, leads and lags in exports/imports, funds held abroad, advances received pending issue of shares under FDI, capital receipts not included elsewhere, and rupee denominated debt. On a balance of payments basis (i.e.,
```

```json
{"relevant":true,"affects":["fema","rates_lending","fundraising"]}
```

### 30

A data table with no text.

```item
{"source":"RBI: publications","title":"Table 177: State-wise Exports","published":"30 Nov 2026","link":"https://www.rbi.org.in/scripts/AnnualReportPublications.aspx?Id=24313"}
```

```text

```

```json
{"relevant":false}
```
