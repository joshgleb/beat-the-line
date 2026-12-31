// Difficulty for every category (1 easy: the famous hooks, 2 medium, 3 hard). 90s pop songs carry their own lv.
(() => {
  const LV = {
    1: "k-letitgo k-welcome k-hakuna k-newworld k-tryeverything k-unknown k-highway k-colors k-opendoor k-seelight k-happy k-shake k-roar k-firework k-brave k-beautiful k-countonme k-usa " +
       "x-last x-feliz x-holly x-rudolph x-santacoming x-jinglebells x-herecomes x-whitexmas " +
       "c-justdance c-pokerface c-partyrock c-singleladies c-heyya c-dynamite c-sexyback c-onemore c-low c-dontcha c-titanium " +
       "e-believin e-wannadance e-girlsfun e-africa e-rick e-material e-heaven e-hungry e-hip2bsquare e-footloose e-summer69 e-likeavirgin e-jessie " +
       "r-satisfaction r-freefallin r-pianoman r-gotyou r-feeling r-dreamon r-heyjude r-brown r-alabama r-hotelca " +
       "s-ghost s-danger s-timeofmylife s-mammamia s-cheers s-kissgirl s-stand s-mrsrobinson s-ilikeit s-circleoflife s-powerlove s-stayin",
    2: "k-snowman k-howfar k-bruno k-friend k-undersea k-partworld k-mulan k-firsttime k-lovetonight k-golden k-feeling k-bestday k-speechless k-milliondreams " +
       "x-aiwfc x-jbrock x-rockin x-beginning x-letitsnow x-frosty x-sleighride x-merrylittle x-mostwonderful x-santatell x-wonderland x-grinch x-happyxmas " +
       "c-badromance c-gotta c-umbrella c-wefoundlove c-giveme c-tiktok c-toxic c-crazyinlove c-everytime c-yeah " +
       "e-prayer e-takeonme e-billiejean e-tiger e-wakeme e-rule e-eclipse e-jett e-sugar " +
       "r-bohemian r-dontstop r-sweetchild r-rain r-dreams r-americanpie r-proud r-rockyou r-takeiteasy r-dancingdark " +
       "s-friends s-flashdance s-shallow s-skyfall s-grease s-happy s-greatestshow s-eye s-oh",
    3: "k-surface k-guest k-bare k-fightsong k-dynamite " +
       "x-mistletoe x-wonderful x-xmassong x-blue x-underneath x-christmastree x-babycome " +
       "c-summer c-hips e-walklike e-eileen r-joker r-tinydancer r-wayward s-greatest",
  };
  const map = {};
  for (const [lv, ids] of Object.entries(LV)) for (const id of ids.split(/\s+/)) map[id] = +lv;
  for (const list of [window.KIDS_SONGS, window.XMAS_SONGS, window.CLUB_SONGS, window.EIGHTIES_SONGS, window.ROCK_SONGS, window.SCREEN_SONGS, window.COUNTRY_SONGS])
    for (const s of list || []) if (!s.lv) s.lv = map[s.id] || 2;
})();
