// src/config/whatsNew.js
// End-user "What's New" entries — NEWEST FIRST.
//
// When you ship user-facing changes, bump `version` (use today's date as
// YYYY.MM.DD) and add a new entry at the top with plain-language,
// benefit-focused bullets. The next time each person opens the app, the popup
// shows every entry newer than what their device last saw — so if several
// releases stacked up between visits, they see them all at once (tracked
// per-device in localStorage).
//
// Skip adding an entry when a release has nothing a user would notice
// (refactors, config, infra) — the popup only fires when a newer `version`
// appears.

export const WHATS_NEW = [
  {
    version: '2026.12.24',
    date: 'December 2026',
    items: [
      '🔔 Planners get a phone ping when someone adds an event or changes its menu. Turn on phone notifications right in Settings, no need to open Hive.',
    ],
  },
  {
    version: '2026.12.23',
    date: 'December 2026',
    items: [
      'There is an Ask button now. Ask what you can make with what is expiring, plan a dinner, or send a photo of a receipt, and Hive drafts the change for you to confirm. It can remember things like “we are out of eggs on Sundays”.',
      'KitchenHub has a whole new look. It opens on your week: every meal is a plate on the board, and you drag a plate to move it to another day. Lines show which dinner feeds which leftovers.',
      'Your recipes are books on a shelf now. Tap one to pull it out and turn the pages, or flip through the handwritten cards in the recipe tin. Dishes and All recipes are still there.',
      'Food at home shows how full things are. Tap a food to use, refill, replace, toss or freeze it, and every one can be undone.',
      'The shopping list is grouped by store. Add your stores, send each item to one, and it remembers. When you are home, Put it away fills the kitchen.',
      'Events, spending, HelloFresh and the fridge display each have a clear way in and a clear way out. Printed cards and menus say when a dish contains alcohol.',
      'No more endless “Loading...”. If your sign-in has run out you go straight to the sign-in page, and a slow connection gives you a Try again button.',
      'Share a recipe: the three dots on any recipe now have Share, which sends a PDF of it with a link back to it in KitchenHub.',
    ],
  },
  {
    version: '2026.12.22.3',
    date: 'December 2026',
    items: [
      'Print tent cards and a menu for any event day: open the event on the Events page and tap Print tents and menu. Describe a theme and AI makes the look and fun dish names, or start from Halloween, Harvest, Game day or Christmas. Cards print three to a page, ready to cut, fold and stand up.',
    ],
  },
  {
    version: '2026.12.22.2',
    date: 'December 2026',
    items: [
      '\u{2795} Add recipe is now one button. Paste a link or the recipe text, describe a dish, or attach photos, PDFs and files, and Claude reads it into a recipe for you to check. Prefer to type it yourself? That is a button too.',
    ],
  },
  {
    version: '2026.12.22.1',
    date: 'December 2026',
    items: [
      "If you plan events in someone else's kitchen, you now see only Events, Recipes and Shopping, with no waste-alerts bell.",
    ],
  },
  {
    version: '2026.12.15.2',
    date: 'December 2026',
    items: [
      '\u{1F4D8} Facebook hides reel captions from other apps, so KitchenHub now has a Paste copied caption button: copy the caption in Facebook, open the link tab and tap it.',
    ],
  },
  {
    version: '2026.12.15',
    date: 'December 2026',
    items: [
      '\u{1F4F1} Share an Instagram or Facebook reel straight to KitchenHub and its recipe is read from the caption. No video is downloaded. If the recipe is only in the video, share a screenshot of it instead.',
    ],
  },
  {
    version: '2026.12.14',
    date: 'December 2026',
    items: [
      '\u{1F9C2} Every recipe step now shows the ingredients it uses, with how much when the step uses only part (like 2 cups of the cheddar). It shows on the recipe page, the meal sheet and in cook mode.',
    ],
  },
  {
    version: '2026.12.02.3',
    date: 'December 2026',
    items: [
      '\u{1F5D1}\u{FE0F} Changed your mind about a meal? Tap the bin on it in the meal plan to take it off. Its ingredients come off the shopping list too, and Undo puts it back.',
      '\u{23F0} Dinner prep reminders on your phone: a ping the evening before to thaw the meat, marinate or soak the beans, on the day a make-ahead job fits, and when it is time to start cooking to eat on time. Set your dinner time in Settings, then Prep reminders. They come through Hive\u2019s phone notifications.',
      '\u{2B50} Star the recipes you love. Tap Favorites on the Recipes page to see only those.',
      '\u{1F4DD} Add your own notes to any recipe, like "Brought to Halloween 2004, big hit". Search finds them too.',
      '\u{270F}\u{FE0F} Rename any recipe: tap the pencil next to its name.',
      '\u{231B} The 9 AM "use it up" alert now comes to your phone too, through Hive\u2019s phone notifications, with your other morning reminders.',
    ],
  },
  {
    version: '2026.12.01.2',
    date: 'December 2026',
    items: [
      '\u{1F6D2} The shopping list keeps up with your kitchen: once you put food away, meal ingredients you now have come off the list, even when the recipe calls them something else (onion and yellow onions, garlic cloves and minced garlic, kosher salt and salt).',
      '\u{2705} Adding food to your kitchen takes anything you typed on the list for the same food off it, so buying yellow onions clears "onions".',
    ],
  },
  {
    version: '2026.12.01.1',
    date: 'December 2026',
    items: [
      '\u{1F33F} A fresh look: herb green, clearer type and darker, easier-to-read text everywhere.',
      '\u{1F4F1} On a phone, Plan and Shopping now have their own tabs at the bottom. Waste alerts are on the bell at the top.',
      '\u{1F37D}\u{FE0F} Home opens on what you are cooking today, with the food to use first right under it.',
      '\u{1F9CA} Food that is going off now has a red or amber edge and a clear label, instead of a whole pink card.',
    ],
  },
  {
    version: '2026.11.29.2',
    date: 'November 2026',
    items: [
      '\u{1F372} Cooked too much? Open the meal after you mark it cooked and tap Put in the fridge. The leftovers go in your kitchen with the day to eat them by (four days for most dishes, two for fish) and the day to freeze them by, and they show on the meal plan and in Waste Alerts until you tap Finished.',
      '\u{1F501} Planned the same dish twice in a few days, or for more people than usual? The meal plan says to cook once for both, how long the rest keeps, and when to freeze a share that would not last.',
      '\u{23F3} A night with more hands-on cooking than it has time for now says so, and suggests what to do on a quieter day: the dough, the sauce, the whole stew, the marinade. The same tips are in the day\u2019s Timeline.',
    ],
  },
  {
    version: '2026.11.29.1',
    date: 'November 2026',
    items: [
      '\u{1F4CB} Your amounts stay right without logging every splash of milk. At the weekend, the home screen asks \u201cIs this how much you still have?\u201d about the things you buy or cook with most. Tap Right, or type what is really there.',
      '\u{1F37D}\u{FE0F} The meal plan and shopping list ask the same about what this week\u2019s meals use, so the list buys only what is missing.',
      '\u{1F522} Any time, tap Amount on an item in your kitchen to say how much is left. Less comes off the oldest purchase first.',
      '\u{270F}\uFE0F Bought something more than once? Edit it to change each purchase\u2019s amount and use-by date on its own, or remove one.',
    ],
  },
  {
    version: '2026.11.28.8',
    date: 'November 2026',
    items: [
      '\u{1F37D}\u{FE0F} Make a recipe bigger or smaller. On a recipe or in cook mode, change the servings or tap \u00bd\u00d7, 2\u00d7 or 3\u00d7, and every amount changes in kitchen measures: \u201c\u00bd cup\u201d, not \u201c8 tbsp\u201d. Salt and spices go up a little less than the rest, eggs stay whole, and a cake warns you before you triple it. Your saved recipe never changes.',
      '\u{1F4C5} A meal planned for more people than the recipe makes shows the amounts for your table, opens cook mode at that size, and puts the right amounts on the shopping list.',
      '\u{1F504} Out of something? A recipe and the shopping list now suggest what you have that will do, like half-and-half for heavy cream in a sauce, and say how good a swap it is. Heavy cream also counts as cream, and red onions as onions.',
      '\u{23F0} Tap Timeline on a day in the meal plan, or on an event day, and say when you want to eat. You get every step with a start time, worked back from dinner, with the marinade or the long simmer flagged first.',
      '\u{1F9CA} Thaw reminders know a big turkey needs days in the fridge, not one night, and say how long it keeps once thawed.',
    ],
  },
  {
    version: '2026.11.28.7',
    date: 'November 2026',
    items: [
      '\u{1F504} Rename something in your kitchen and the shopping list keeps up. Renaming Whole milk to Milk used to leave the list asking for milk you already had.',
      '\u{1F95B} Buy more of something you already have and it is added to that item instead of making a second one. Each purchase keeps its own expiry date, the card lists them, Waste Alerts warns about the oldest, and cooking uses the oldest first. Works from the shopping list cart and from Add Item in your kitchen.',
    ],
  },
  {
    version: '2026.11.28.6',
    date: 'November 2026',
    items: [
      '\u{1F6D2} The shopping list has a cart. Tick something off and it moves to the Cart. Back home, tap Add all to kitchen, or Add on one line, and it goes straight into your inventory: milk and chicken to the fridge, frozen peas to the freezer, pasta to the cabinets, or added to what you already have. Tap Change on a line to pick a different amount or place first.',
      '\u{2728} The shopping list is easier to use in the shop: bigger rows to tap, a bar showing how much is in the cart, and \u201cAlready in your kitchen\u201d folded away until you want it.',
    ],
  },
  {
    version: '2026.11.28.5',
    date: 'November 2026',
    items: [
      '\u{1F6D2} The shopping list knows what you have much better. Russet potatoes cover \u201cpeeled and chopped russet potatoes\u201d, whole milk covers milk, shredded cheddar covers sharp cheddar cheese, and a bunch of parsley covers a spoonful of it. A line like \u201csour cream or Greek yogurt\u201d is crossed off when you have either one. Things that only share a word, like sweet potatoes and potatoes, still count as different.',
    ],
  },
  {
    version: '2026.11.28.4',
    date: 'November 2026',
    items: [
      '\u{1F514} Your daily alerts on the Waste Alerts page now clear themselves after a week, so old ones stop piling up. Tap Clear all to empty the list any time.',
    ],
  },
  {
    version: '2026.11.28.3',
    date: 'November 2026',
    items: [
      '\u{1F37D}\uFE0F Having a guest one night? In Plan my week, tap Restriction under that day to add something like no beef just for that dinner, on top of the week\u2019s restrictions.',
      '\u{1F35D} Planned dinners are always whole meals now. Sauces, dressings, seasonings and the like are no longer picked as a dinner on their own.',
      '\u{23F0} Prep tips are worth reading now: thaw the chicken the night before, brown all the ground beef at once for two dinners, marinate overnight, blind-bake the crust ahead, cook one pot of rice for two meals. No more \u201cprep salt\u201d or chopping reminders.',
      '\u{1F6D2} The shopping list from your plan is smarter: garlic cloves and garlic, salted and unsalted butter, and the kinds of parsley are one line each, water never shows up, and \u201ccanola or vegetable oil\u201d counts as stocked when you always have either.',
      '\u{1F4C5} The meal plan page is redesigned. Each day is a clean row of meals with recipe photos and nothing cut off, on your phone and the fridge tablet. Tap a meal to see the recipe right there, with ingredients, steps, Start cooking, and Move, Edit or Remove. Tick a meal to mark it cooked, or drag it to another day.',
    ],
  },
  {
    version: '2026.11.28.2',
    date: 'November 2026',
    items: [
      '\u{2728} Planning your week works again, and asks what you want first. Tap Plan my week to pick the kinds of food, any restrictions like no pork or gluten-free, how many people eat each day, and which days to skip. It picks from your own recipes, favoring what you can already make with your food and staples. Tick Find new recipes with AI to mix in a few new dinners, which are saved to your recipes.',
      '\u{2699}\uFE0F Settings is easier to find your way around, on phones too, and has a new Meal planning section for your usual servings (2 to start), restrictions, favorite kinds of food and days you skip.',
      '\u{1F50D} Adding a meal to the plan is much faster. One box searches all your recipes as you type, by name, ingredient or tag, and finds them even with a typo. Tap Beef, Poultry, Dairy-free and the other chips to narrow the list. Your favorites and recently planned meals are at the top, star any recipe to make it a favorite, and the bottom of the screen always shows what you are adding. Type anything that is not a recipe, like Takeout, and add it as it is.',
      '\u{1F95B} Out of buttermilk but have milk and a lemon? KitchenHub now knows you can make it. Recipes, meal plan ideas and the Waste Alerts suggestions count ingredients you can make from what you have, like buttermilk, brown sugar, self-rising flour and powdered sugar, and the recipe page tells you how. They stay off your shopping list too.',
    ],
  },
  {
    version: '2026.11.28.1',
    date: 'November 2026',
    items: [
      '\u{1F3F7}\uFE0F Every recipe is now tagged with its meat (beef, pork, poultry, fish, shellfish, lamb or no meat) and what it is free of (dairy, eggs, gluten, nuts, soy, sesame), worked out from the ingredients. Pick tags like poultry and dairy-free together to find just those recipes. New recipes are tagged when you save them.',
      '\u{1F95B} Gallons are now a unit when you add food, and imported recipes understand them.',
      '\u{1F9C2} Importing a spreadsheet can now add your Always Have staples. Add an Always Have column with yes for spices, oils and other things you keep stocked, and an Also Covers column for the other names a recipe might use, like salt for kosher salt. Staples can leave quantity blank.',
    ],
  },
  {
    version: '2026.11.28',
    date: 'November 2026',
    items: [
      '\u{1F4C5} Plan as far ahead as you like. The meal plan now says which week you are on, the arrows are easier to hit, and tapping the dates opens a calendar to jump to any week. When you add a meal you can pick any day, not just this week.',
      '\u{1F4F1} Adding food on your phone is smoother. The form stays put while you fill it in, number fields bring up the number pad, Return moves to the next field, and your phone stops offering contacts and addresses in the boxes. Bushels are now a unit too.',
    ],
  },
  {
    version: '2026.11.27.1',
    date: 'November 2026',
    items: [
      '\u{1F9D1}\u200D\u{1F373} Cook mode got smarter. Each step shows exactly which ingredients it uses and how much, steps you can do while something bakes or boils share one card, the next step peeks in at the bottom, and every card fits the screen with no scrolling. On the fridge tablet, cook mode now stays up for as long as you cook instead of going back to Fridge Board.',
    ],
  },
  {
    version: '2026.11.27',
    date: 'November 2026',
    items: [
      '\u{1F4F6} Lost signal in the kitchen? What was on screen stays there. Your inventory, recipes and lists keep showing what they had a moment ago instead of going blank.',
    ],
  },
  {
    version: '2026.11.26.1',
    date: 'November 2026',
    items: [
      '\u{1F373} Cook any recipe, step by step. Open a recipe and tap Cook: gather the ingredients, then follow one big card per step, with its timer right there. It works whether or not the recipe is on your meal plan, and the last card logs it as cooked.',
    ],
  },
  {
    version: '2026.11.25.3',
    date: 'November 2026',
    items: [
      '\u{1F414} Eggs from the farm. Eggs logged on Galaxy Farm now go straight into your Eggs, in the fridge, and eggs given away or sold there come off. The card says how many came in today. Cooking and your own edits work as before, and eggs stay off the shopping list while the hens are laying.',
    ],
  },
  {
    version: '2026.11.25.2',
    date: 'November 2026',
    items: [
      '\u{1F91D} Plan events with people outside your household. Share one event from its card, or add event partners under Settings \u2192 Household who plan all your events and use your recipe book. They never see your pantry or meal plan. Note who\u2019s bringing each dish.',
      '\u{1F5BC}\uFE0F Dish covers are made from their recipes\u2019 photos, or choose one with \u201CUse as dish cover\u201D. Family recipe cards show their original scan.',
      '\u{1F517} Add a recipe from a link, or paste one an assistant wrote. It goes straight into the dish it belongs with (one tap to confirm) with a cover photo.',
    ],
  },
  {
    version: '2026.11.25.1',
    date: 'November 2026',
    items: [
      '\u{1F37D}\uFE0F Dishes. Recipes for the same food sit together: open \u201CLasagna\u201D to see every lasagna recipe you have, each with its own ingredients, steps and photo. Star a favorite, move a recipe to another dish, or rename and merge dishes. Plan a dish for a night and pick which recipe when you cook.',
      '\u{1F6D2} Shop by store, the Let\u2019s Eat way. Add stores under \u201CStores\u201D on the shopping list, send each item to the one you buy it at, and read the list store by store. An item remembers its store for next time, and how many is now optional.',
      '\u{1F389} Events. Plan Thanksgiving or a birthday with a date or none, guests, notes and a menu of dishes, over one day or several, then put its whole menu on the shopping list in one tap.',
    ],
  },
  {
    version: '2026.11.25',
    date: 'November 2026',
    items: [
      '\u23F2\uFE0F Kitchen timers that ring. Tap the timer button in the corner, or \u201CStart a 10 minute timer\u201D under a recipe step. When it\u2019s done it chimes, buzzes your phone and pops up until you tap Stop. Timers keep counting if you reload or close the app, and the fridge board and everyone\u2019s phones see the same ones. Allow notifications when asked and a finished timer also shows as a notification on that device.',
      '\u{1F4C5} Meals you plan for a day in Let\u2019s Eat now show up on that day in your meal plan, linked to the recipe. Move the day and they move; take a recipe off and it goes. Meals you add here are left alone.',
    ],
  },
  {
    version: '2026.11.18',
    date: 'November 2026',
    items: [
      '\u{1F9C2} Mark things you always have. When you add or edit an item, switch on \u201CI always have this\u201D for salt, spices, bouillon and the like. It stops showing up on your shopping list, cooking a meal no longer uses it up, and you won\u2019t get expiry alerts for it. Use \u201CAlso counts as\u201D for stand-ins: bouillon can count as chicken broth.',
      '\u{1F527} Fixed: some older inventory items (sample data, early imports) could not be edited and showed a permissions error. Saving one now repairs it.',
    ],
  },
  {
    version: '2026.11.17.1',
    date: 'November 2026',
    items: [
      '\u{1F6D2} The shopping list reads like a shopping list. Recipe prep notes are gone (\u201CChicken breast\u201D, not \u201CBoneless Skinless Chicken Breast, Cut Into Bite-Sized Pieces\u201D), the same ingredient from different recipes is one line, teaspoons and tablespoons add up, amounts show as fractions (\u201C\u2153 cup\u201D, not \u201C0.33 cup\u201D), and more things land in the right aisle.',
      '\u2705 Tick anything off. Lines that come from your meal plan now have a checkbox too, and move to \u201CIn the trolley\u201D once you\u2019ve got them \u2014 on your phone, on the meal plan page, or on Fridge Board.',
    ],
  },
  {
    version: '2026.11.17',
    date: 'November 2026',
    items: [
      '\u{1F50C} Connect Fridge Board, or another of your apps, yourself. Under Settings \u2192 Connected apps, tap \u201CConnect an app\u201D, give it a name and copy the code it shows you into that app. You can see when each one last checked in, and Revoke cuts one off straight away.',
    ],
  },
  {
    version: '2026.11.09.1',
    date: 'November 2026',
    items: [
      '\u{1F4AC} Save recipes from ChatGPT or Claude. On the Recipes page, tap Import, then \u201CCopy format\u201D and send it to the assistant with your request. Paste what it writes back and the recipe lands in your library with its ingredients, steps, servings and times filled in. On Android you can also share a reply straight to MyKitchenHub.',
      '\u{1F4E5} Bring your Pestle recipes over in one go. Under Import \u2192 Pestle export, choose the zip from Pestle\u2019s \u201CExport all\u201D. You see what will come in before anything is saved, recipes already in your library are skipped, and every imported recipe is tagged \u201Cpestle\u201D so you can find them.',
      '\u{1F4DD} Recipes now show their description, your notes, and a link back to the site they came from, and ingredient lines read the way they were written (\u201C\u00BD tsp salt\u201D rather than \u201C0.5 tsp salt\u201D).',
    ],
  },
  {
    version: '2026.08.20.7',
    date: 'August 2026',
    items: [
      '\u{2705} Updates stop claiming to have failed when they worked. The check that spots a stuck update was reading the version number alone \u2014 and since several builds can share one, a perfectly good update looked like a failed one and offered to wipe the app and reinstall. It now checks whether the new version is genuinely still sitting there unapplied, so Force Update only appears when something really is stuck.',
      '\u{1F50E} The footer now shows a short build code next to the version, e.g. v0.10.7 (a3f9c1). It changes with every release even when the version number does not, so after an update you can tell at a glance whether the new code actually landed.',
    ],
  },
  {
    version: '2026.08.20.6',
    date: 'August 2026',
    items: [
      '\u{2B07}\u{FE0F} One tap is enough. \u201CUpdate Now\u201D now looks for the newest version before it switches over, so it no longer lands you on a build that was already out of date and asks you to update all over again.',
      '\u{1F522} The fridge board counts what is on each list. \u201CEat these first\u201D and the shopping list both show how many, so you can tell from across the kitchen whether there is anything to do.',
    ],
  },
  {
    version: '2026.08.20.5',
    date: 'August 2026',
    items: [
      '\u{1F4FA} The fridge board is calmer. \u201CEat these first\u201D is smaller and quieter \u2014 it is a nudge on your way past, not the thing you walked over to read \u2014 which leaves the shopping list the room it was short of.',
      '\u{1F6D2} That list is now read-and-add only on the fridge. No tick boxes and no delete buttons on a screen anyone can brush past; ticking off and clearing out still live on your phone and the Shopping List tab, where you actually are when you are doing it.',
      '\u{1F504} If an update ever fails to take hold, the app now notices instead of asking you again and again. It says so plainly and offers a Force Update that clears everything out and reinstalls from scratch.',
    ],
  },
  {
    version: '2026.08.20.4',
    date: 'August 2026',
    items: [
      '\u{1F4FA} On the fridge board, tap a meal to open its recipe \u2014 method and ingredients, without going and finding it on your phone.',
      '\u{1F4DC} The two lists on the board scroll now. \u201CEat these first\u201D and the shopping list used to stop after a few items and tell you there were more; now the whole list is there, and the panel says how many are below the fold.',
      '\u{1F6D2} And you can add to the shopping list from the fridge \u2014 type in what you have just noticed you are out of, without unlocking anything.',
    ],
  },
  {
    version: '2026.08.20.3',
    date: 'August 2026',
    items: [
      '\u{1F504} \u201CUpdate Now\u201D now actually updates. It used to put the new version in place and then quietly fail to switch to it \u2014 the popup vanished and you carried on running the old app. Tapping it installs the new version, clears out the old files and reloads.',
      '\u{23F3} And you can see it happening: the card stays up with a progress bar and tells you which step it is on, instead of disappearing and leaving you wondering whether the tap registered.',
      '\u{1F4FA} On the fridge tablet the whole thing is scaled up so you can read it from across the kitchen.',
    ],
  },
  {
    version: '2026.08.20.2',
    date: 'August 2026',
    items: [
      '\u{270F}\u{FE0F} Typed a shopping item wrong? Tap the pencil beside it and fix the name, the amount or the units \u2014 no more deleting it and starting again.',
      '\u{1F37D}\u{FE0F} Meals on the plan can be edited too. Change what it feeds, move it from dinner to lunch, or add a note to yourself, without unscheduling it and putting it back.',
      '\u{1F4E6} Deliveries can be corrected after the fact \u2014 the day it actually turned up, which week it was for, and whether you have cooked it yet.',
    ],
  },
  {
    version: '2026.08.20.1',
    date: 'August 2026',
    items: [
      '\u{1F6D2} The shopping list has its own tab now, so you can open it in the shop without going through the meal plan first.',
      '\u{1F9FA} It is grouped by aisle \u2014 produce, bakery, meat, dairy, frozen, pantry, drinks \u2014 in the order most shops are laid out, so you walk the place once instead of doubling back for the milk.',
      '\u{1F4DD} Things you typed in and things your meals need sit together under the same heading. Standing at the dairy fridge, milk is one errand however it got on the list.',
    ],
  },
  {
    version: '2026.08.20',
    date: 'August 2026',
    items: [
      '\u{1F6D2} The shopping list will now take things the recipes never asked for. Batteries, kitchen roll, a birthday cake \u2014 type it in the box on the meal plan page and it stays there, through a reload and into next week, until you have bought it.',
      '\u2705 Tick something off as it goes in the trolley. Tapped the wrong one in the middle of the shop? Tap it again and it comes straight back. \u201cClear\u201d empties the trolley when you get home.',
      '\u{1F95B} If you write down milk and the week\u2019s meals need milk too, you get both lines and a note saying so \u2014 rather than one line with a number that came from two different places.',
      '\u{1F4FA} The fridge board has the list on it now, in the corner that used to say \u201cComing soon\u201d. Everything still to buy, big enough to read on your way past with your coat on \u2014 and whatever you ticked off is already gone from it.',
    ],
  },
  {
    version: '2026.08.15.8',
    date: 'August 2026',
    items: [
      '\u{1F4C5} The fridge board now shows the whole week, Monday to Sunday, with the date on every day \u2014 so you can see Thursday is empty without counting forwards from today.',
      '\u{1F373} The week has swapped places with the list of food to use up, and taken the bigger half of the screen. Standing at the fridge, what you are cooking is usually the question.',
    ],
  },
  {
    version: '2026.08.15.7',
    date: 'August 2026',
    items: [
      '\u{1F4FA} Got a spare tablet? Stick it on the fridge. There is a new board that shows what needs eating first and what is planned for tonight, in type you can read from the other side of the kitchen \u2014 and it keeps itself up to date.',
      '\u{1F517} Find it under Settings \u2192 Fridge Display, or go straight to /kiosk. Turn on the switch there and that tablet drifts back to the board a couple of minutes after anyone stops using it, so nobody finds a half-finished form waiting for them.',
    ],
  },
  {
    version: '2026.08.15.6',
    date: 'August 2026',
    items: [
      '\u{1F50D} The recipe filters now fold away. On a phone the tag list and the four dropdowns used to fill the screen before a single recipe appeared \u2014 tap \u201cFilters\u201d to open them, and the button tells you how many you have on.',
      '\u{1F3F7}\uFE0F Only the first dozen tags are shown now, with a \u201c+ more\u201d for the rest. A tag you have switched on always stays visible, so you can always switch it off again.',
      '\u{1F4C4} Long forms scroll properly. Adding an item, a storage place, or importing a spreadsheet no longer pushes the Save button off the bottom of a small screen.',
      '\u{1F44D} Taps land straight away instead of pausing first, and the app no longer drifts off-center if you pinch or double-tap by accident.',
    ],
  },
  {
    version: '2026.08.15.5',
    date: 'August 2026',
    items: [
      '📶 The row of buttons along the bottom of your phone no longer disappears when the signal drops. The “you’re offline” message used to sit right on top of it — so the moment you needed the app to keep working, you could not get around it.',
      '🖼️ A photo with a see-through background no longer comes out with a black one when you add it to a recipe.',
      '🙈 If something does go wrong, the message you see can no longer accidentally carry a web address or a long string of letters and numbers from behind the scenes.',
      '🔁 Signing up on a patchy connection is safer. If your kitchen was set up but the app could not read it back straight away, it no longer tells you signing up failed when everything is in fact ready and waiting.',
    ],
  },
  {
    version: '2026.08.15.4',
    date: 'August 2026',
    items: [
      '🔒 Recipes other cooks added are now properly theirs. The delete button only shows on recipes you added yourself — and a recipe someone else put in the shared book can no longer be removed by anyone but them. You can still fix a typo or tick off that you cooked it.',
    ],
  },
  {
    version: '2026.08.15.3',
    date: 'August 2026',
    items: [
      '📱 The app now has a row of buttons along the bottom on your phone — kitchen, recipes, and what needs eating are one tap away instead of three.',
      '👆 Every button, link and box is now big enough to hit with a thumb, including the fiddly little ones.',
      '⚡ Opening the app is quicker: it now downloads only the page you asked for instead of all eight at once.',
      '📶 It keeps working when the signal drops. Your kitchen is still there to look at, and anything you add is saved as soon as you are back.',
      '🔔 The bell at the top finally shows how many things are about to go off. It had been stuck on nothing this whole time.',
      '💬 When something goes wrong it now says what happened in plain English, instead of showing a code only a developer could read.',
      '📷 Recipe photos are shrunk before they are saved, so adding one does not eat your data.',
    ],
  },
  {
    version: '2026.08.15.2',
    date: 'August 2026',
    items: [
      '📖 There is a proper guide now. Every part of the app — your fridge, your recipes, your HelloFresh box, the weekly plan — written up in plain English, with a troubleshooting page for when something looks wrong.',
      '🔒 Your kitchen is locked down properly. Only you can touch your food, your shopping and your week, and nobody can delete a recipe out of the shared library that they did not add themselves.',
      '❄️ Your default fridge, freezer and pantry can no longer be removed by accident.',
      '🩹 Editing something can no longer quietly leave it without a name — a few edits used to be able to blank out the very thing you were looking at.',
    ],
  },
  {
    version: '2026.08.15.1',
    date: 'August 2026',
    items: [
      '🛒 The shopping list is better at arithmetic. It no longer adds 2 cups of flour to 200g of flour and asks you to buy 202 cups, and when you already have some of something it tells you how much instead of quietly making you buy the lot again.',
      '📅 “Generate plan” now leaves alone any night you have already sorted — a meal you added yourself, one from your HelloFresh box, or one you added from Waste Alerts — instead of putting a second dinner on top of it.',
      '🍳 Ticking “Cooked” twice no longer takes the ingredients out of your kitchen twice.',
      '🗑️ Ticked the wrong meal, or planned a recipe you have since deleted? You can now take a cooked meal back off the board.',
    ],
  },
  {
    version: '2026.08.15',
    date: 'August 2026',
    items: [
      '📆 Expiry dates now read the way you would say them. Something stamped for today says “Expires today” right up to bedtime, instead of flipping to “tomorrow” for most of the day — and the morning alert and the app finally agree with each other.',
      '❄️ Freezer suggestions stopped offering to rescue food that has already gone off. Freezing keeps things; it cannot bring them back, and it used to promise nine more months on last week’s chicken.',
      '⏳ If you set your own use-by on something, the freezer now tells you what freezing will really buy you, and half a pack keeps the same date as the half you left out.',
      '🥚 A recipe calling for “egg” now finds the eggs in your fridge. Singular and plural no longer count as different food.',
      '🎉 When nothing is about to go off, the Waste Alerts page just says so, once — instead of four separate panels each reporting nothing.',
      '📥 Imported food now gets the right shelf life for what it actually is — chicken two days, rice two years — and if your file set a use-by date, we leave it exactly as you put it.',
    ],
  },
  {
    version: '2026.08.14.6',
    date: 'August 2026',
    items: [
      '📖 Recipes are here. Everything you cook lives in one place — search it by name, by tag, or by an ingredient you need to use up.',
      '➕ Add your own recipes: type the ingredients with autocomplete from your own kitchen, build the steps one at a time, and add a photo.',
      '✅ Open a recipe and the ingredients you already have are ticked off, so you know what to buy before you start.',
      '👨\u200d🍳 Tap “I cooked this” and the app keeps count, so you can see which meals are actually in your rotation.',
      '✏️ Changed your mind about a recipe you added? Edit it, or delete it after a confirmation.',
    ],
  },
  {
    version: '2026.08.14.5',
    date: 'August 2026',
    items: [
      '📸 Snap a photo of your HelloFresh recipe card and the app reads the ingredients and steps off it. You get to check everything before it is saved.',
      '🔗 Got the link instead? Paste a HelloFresh recipe link and it fills itself in. No card and no link — type it in yourself.',
      '📦 Tell the app your box arrived and every ingredient goes straight into your fridge with its own use-by date, so nothing gets forgotten at the back.',
      '🗓️ Your box’s meals land straight on your Meal Plan — one on delivery day, then every other evening — so you are not cooking three dinners on a Monday.',
      '🚚 A new delivery history shows every box you have logged, what came in it, and how much it stocked your kitchen.',
    ],
  },
  {
    version: '2026.08.14.4',
    date: 'August 2026',
    items: [
      '🏠 Your dashboard is live. It now counts what is actually in your kitchen, how much of it is about to go off, how many recipes you have, and how many dinners are planned this week.',
      '⏰ “Urgent alerts” lists the things to cook first, worst offender at the top, so nothing quietly rots at the back of the fridge.',
      '🗓️ The week now shows all seven days at a glance, with the gaps visible — so you can see Thursday has nothing on it before Thursday arrives.',
      '📊 New Analytics page: what you buy most often, what it usually costs, how your grocery spend moves month to month, and which shop was cheapest for each thing.',
      '📋 Every chart has a “View as table” link, so you can read the numbers straight if you would rather not squint at a graph.',
    ],
  },
  {
    version: '2026.08.14.3',
    date: 'August 2026',
    items: [
      '⚠️ New Waste Alerts page: everything about to go off, in one place, worst first.',
      '❄️ Move something to the freezer and it now actually keeps longer — one tap for “Freeze All”, or freeze half and cook the rest tonight.',
      '🍳 See which recipes use up what is about to expire, and add one to your meal plan in a tap.',
      '📅 Expiry dates are smarter: chicken gets two days in the fridge, rice gets two years in the pantry. Type your own number any time and we will leave it alone.',
      '🔔 A daily morning alert tells you what needs eating. Turn on a text as well in Settings → Waste Alerts.',
    ],
  },
  {
    version: '2026.08.14.2',
    date: 'August 2026',
    items: [
      '📅 Meal Plan is here: a week at a glance, with dinner on every day. Drag a meal to a different night, or pick a new day from the menu on the card.',
      '✨ Tap “Generate plan” and the week gets planned around whatever is closest to going off in your fridge — allowing for your dietary needs, the things you don’t like, and the nights your HelloFresh box already covers.',
      '🛒 The shopping list builds itself from the week’s meals, and quietly separates out what you already have.',
      '🍳 Tick “Cooked” when dinner is done and the ingredients come straight out of your kitchen count — no more updating it by hand.',
      '🥘 When two meals share prep or oven time, you’ll get a nudge to cook them together and save yourself a second session at the stove.',
    ],
  },
  {
    version: '2026.08.14.1',
    date: 'August 2026',
    items: [
      '📄 Stocking the app from scratch no longer means typing every item in one at a time — hit “Import CSV” on the Inventory screen and bring in a whole spreadsheet at once.',
      '👀 Before anything is saved, you see exactly which rows will be added and which need a fix, with the line number and the reason for each one.',
      '🧊 Put “Main Fridge”, or just “fridge”, in the location column — either way the item lands where you keep it, with an expiry date already worked out.',
      '🧾 Every import is logged, so you can look back and see what that spreadsheet actually added.',
    ],
  },
  {
    version: '2026.08.14',
    date: 'August 2026',
    items: [
      '🏷️ Your default storage locations (Main Fridge, Freezer, Pantry, Counter) now show their names properly instead of appearing blank.',
      '📴 Offline mode actually works now — the app caches itself properly so you can check your kitchen without a signal.',
      '🔢 The version at the bottom of the screen now tells you exactly which build you are on.',
    ],
  },
  {
    version: '2026.07.26',
    date: 'July 2026',
    items: [
      '🐛 Spot a bug or have an idea? There’s now a “Report a bug or request a feature” link in the footer.',
    ],
  },
];
