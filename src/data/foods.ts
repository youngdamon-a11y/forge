import type { Food } from '../lib/types'

// Typical values per 100 g: name | kcal | protein | carbs | fat | fibre | serving label=grams ; ...
const ROWS = `
Chicken breast, cooked|165|31|0|3.6|0|1 breast=150;Palm size=100
Chicken thigh, cooked|209|26|0|10.9|0|1 thigh=85
Turkey mince, cooked|189|27|0|8.3|0|1 serving=125
Turkey breast, cooked|147|30|0|2.1|0|1 serving=120
Beef mince 5% fat, cooked|174|26|0|7.5|0|1 serving=125
Beef mince 20% fat, cooked|254|25|0|17|0|1 serving=125
Sirloin steak, cooked|206|29|0|9.5|0|1 steak=200
Ribeye steak, cooked|271|25|0|19|0|1 steak=225
Pork chop, cooked|231|26|0|14|0|1 chop=150
Pork loin, cooked|187|28|0|7.5|0|1 serving=120
Bacon, grilled|337|25|1|26|0|1 rasher=25
Ham, sliced|110|19|1.5|3|0|1 slice=25
Lamb, roasted|258|25|0|17|0|1 serving=120
Sausage, pork|290|14|8|22|0.8|1 sausage=57
Salmon, cooked|206|22|0|12.5|0|1 fillet=130
Tuna, tinned in water|116|26|0|1|0|1 tin=112
Cod, cooked|105|23|0|0.9|0|1 fillet=140
Prawns, cooked|99|24|0.2|0.3|0|1 serving=100
Mackerel, smoked|305|19|0|25|0|1 fillet=80
Sardines, tinned|208|25|0|11.5|0|1 tin=90
Egg, whole|143|12.6|0.7|9.5|0|1 large egg=50;2 eggs=100;3 eggs=150
Egg white|52|11|0.7|0.2|0|1 egg white=33
Tofu, firm|144|15|3|9|2.3|1 serving=125
Tempeh|192|20|8|11|5|1 serving=100
Seitan|141|25|7|2|1|1 serving=100
Whey protein powder|390|78|8|6|1|1 scoop=30
Casein protein powder|370|76|8|3|1|1 scoop=30
Plant protein powder|380|72|8|7|4|1 scoop=30
Protein bar|360|33|35|12|10|1 bar=60
Greek yogurt, 0% fat|57|10|3.6|0.4|0|1 pot=170;1 bowl=250
Greek yogurt, full fat|97|9|3.9|5|0|1 pot=170
Skyr|63|11|4|0.2|0|1 pot=150;1 bowl=250
Yogurt, natural|61|3.5|4.7|3.3|0|1 pot=125
Cottage cheese|98|11|3.4|4.3|0|1 serving=150;Half tub=150
Cheddar cheese|403|25|1.3|33|0|1 slice=25;Matchbox size=30
Mozzarella|280|22|2.2|20|0|1 serving=30;1 ball=125
Feta|264|14|4|21|0|1 serving=30
Parmesan|431|38|4|29|0|1 tablespoon=5
Halloumi|321|22|2|25|0|1 slice=30
Cream cheese|342|6|4|34|0|1 tablespoon=15
Milk, semi skimmed|50|3.6|4.8|1.8|0|1 glass=200;Splash=30
Milk, whole|64|3.4|4.7|3.6|0|1 glass=200;Splash=30
Milk, skimmed|35|3.6|4.9|0.2|0|1 glass=200
Oat milk|46|1|7|1.5|0.8|1 glass=200;Splash=30
Almond milk, unsweetened|15|0.5|0.3|1.2|0.2|1 glass=200
Soy milk|43|3.3|2.5|2|0.6|1 glass=200
Butter|717|0.9|0.1|81|0|1 teaspoon=5;1 tablespoon=14
Olive oil|884|0|0|100|0|1 teaspoon=4.5;1 tablespoon=13.5
Coconut oil|892|0|0|99|0|1 tablespoon=13.5
Mayonnaise|680|1|1|75|0|1 tablespoon=14
Light mayonnaise|270|0.7|7|27|0|1 tablespoon=15
White rice, cooked|130|2.7|28|0.3|0.4|1 cup=158;1 serving=180
Brown rice, cooked|123|2.7|26|1|1.6|1 cup=195
Basmati rice, dry|355|8.5|78|0.9|1.2|1 serving=75
Pasta, cooked|158|5.8|31|0.9|1.8|1 serving=200
Pasta, dry|355|12.5|71|1.6|3|1 serving=75
Wholewheat pasta, cooked|149|6|30|1.7|4|1 serving=200
Noodles, egg, cooked|138|4.5|25|2.1|1.2|1 serving=160
Couscous, cooked|112|3.8|23|0.2|1.4|1 serving=150
Quinoa, cooked|120|4.4|21|1.9|2.8|1 serving=150
Potato, boiled|87|1.9|20|0.1|1.8|1 medium=175
Potato, baked|93|2.5|21|0.1|2.2|1 medium=180
Mashed potato|113|2|17|4.2|1.5|1 serving=200
Sweet potato, baked|90|2|21|0.2|3.3|1 medium=150
Oven chips|172|2.7|28|5|2.7|1 serving=150
French fries|312|3.4|41|15|3.8|1 medium=115
Bread, white|265|9|49|3.2|2.7|1 slice=36;2 slices=72
Bread, wholemeal|247|13|41|3.4|7|1 slice=40;2 slices=80
Sourdough bread|250|9|49|1.5|2.7|1 slice=50
Bagel|264|10|52|1.6|2.3|1 bagel=95
Tortilla wrap|310|8|52|8|3|1 wrap=62
Pitta bread|275|9|56|1.2|2.2|1 pitta=60
Naan bread|290|9|50|6|2.2|1 naan=130
Croissant|406|8|46|21|2.6|1 croissant=57
Crumpet|190|6|38|0.8|2|1 crumpet=55
Rice cakes|387|8|82|2.8|4|1 cake=9
Oats, dry|379|13|67|6.5|10|1 serving=40;Large bowl=80
Porridge, made with milk|105|4.7|14|3.4|1.6|1 bowl=250
Granola|470|10|60|20|7|1 serving=45
Cornflakes|378|7|84|0.9|3|1 serving=30
Wheat biscuits cereal|362|12|69|2|10|2 biscuits=38
Muesli|363|10|63|6|8|1 serving=50
Black beans, cooked|132|8.9|24|0.5|8.7|Half tin=120
Kidney beans, cooked|127|8.7|23|0.5|6.4|Half tin=120
Chickpeas, cooked|164|8.9|27|2.6|7.6|Half tin=120
Lentils, cooked|116|9|20|0.4|7.9|1 serving=150
Baked beans|94|5|15|0.5|4|Half tin=207
Edamame|121|12|9|5|5|1 serving=100
Hummus|250|7.5|14|18|5.5|1 tablespoon=20;Quarter pot=50
Broccoli|34|2.8|7|0.4|2.6|1 serving=90
Spinach|23|2.9|3.6|0.4|2.2|1 handful=30
Kale|35|2.9|4.4|1.5|4.1|1 serving=70
Carrots|41|0.9|10|0.2|2.8|1 medium=60
Peas|81|5.4|14|0.4|5.7|1 serving=80
Sweetcorn|96|3.4|21|1.5|2.4|1 serving=80
Green beans|31|1.8|7|0.2|2.7|1 serving=90
Courgette|17|1.2|3.1|0.3|1|1 medium=200
Peppers|31|1|6|0.3|2.1|1 pepper=150
Tomato|18|0.9|3.9|0.2|1.2|1 medium=120
Cucumber|15|0.7|3.6|0.1|0.5|1 serving=80
Lettuce|15|1.4|2.9|0.2|1.3|1 serving=50
Mushrooms|22|3.1|3.3|0.3|1|1 serving=80
Onion|40|1.1|9.3|0.1|1.7|1 medium=110
Cauliflower|25|1.9|5|0.3|2|1 serving=90
Asparagus|20|2.2|3.9|0.1|2.1|5 spears=80
Mixed salad|17|1.3|3|0.2|1.5|1 bowl=100
Mixed vegetables|65|3|13|0.3|4|1 serving=100
Avocado|160|2|8.5|14.7|6.7|Half=75;1 whole=150
Banana|89|1.1|23|0.3|2.6|1 medium=118
Apple|52|0.3|14|0.2|2.4|1 medium=180
Orange|47|0.9|12|0.1|2.4|1 medium=140
Blueberries|57|0.7|14|0.3|2.4|1 handful=75
Strawberries|32|0.7|7.7|0.3|2|1 serving=100
Raspberries|52|1.2|12|0.7|6.5|1 serving=80
Grapes|69|0.7|18|0.2|0.9|1 handful=80
Mango|60|0.8|15|0.4|1.6|1 serving=165
Pineapple|50|0.5|13|0.1|1.4|1 slice=80
Kiwi|61|1.1|15|0.5|3|1 kiwi=70
Pear|57|0.4|15|0.1|3.1|1 medium=175
Dates, dried|282|2.5|75|0.4|8|1 date=8
Raisins|299|3.1|79|0.5|3.7|1 small box=30
Almonds|579|21|22|50|12.5|1 handful=28
Cashews|553|18|30|44|3.3|1 handful=28
Walnuts|654|15|14|65|6.7|1 handful=28
Peanuts|567|26|16|49|8.5|1 handful=28
Mixed nuts|607|20|21|54|7|1 handful=28
Peanut butter|588|25|20|50|6|1 tablespoon=16;2 tablespoons=32
Almond butter|614|21|19|56|10|1 tablespoon=16
Chia seeds|486|17|42|31|34|1 tablespoon=12
Pumpkin seeds|559|30|11|49|6|1 tablespoon=10
Honey|304|0.3|82|0|0.2|1 teaspoon=7;1 tablespoon=21
Jam|250|0.4|62|0.1|1|1 tablespoon=20
Sugar|400|0|100|0|0|1 teaspoon=4
Maple syrup|260|0|67|0.1|0|1 tablespoon=20
Dark chocolate 70%|598|7.8|46|43|11|2 squares=20
Milk chocolate|535|7.6|59|30|3.4|1 bar=45
Crisps|536|7|53|35|4.8|1 bag=25
Popcorn, salted|480|9|50|25|10|1 bag=20
Biscuit, digestive|471|7|63|21|3.8|1 biscuit=15
Ice cream|207|3.5|24|11|0.7|1 scoop=66
Doughnut|426|5|51|22|1.7|1 doughnut=60
Pizza, cheese|266|11|33|10|2.3|1 slice=107
Pizza, pepperoni|282|12|31|12|2.2|1 slice=111
Burger with bun|254|14|24|11|1.3|1 burger=200
Fried chicken|260|21|10|15|0.6|1 piece=140
Chicken nuggets|296|15|16|19|1|6 nuggets=100
Chicken curry|140|12|5|8|1.2|1 serving=300
Chilli con carne|110|9|9|4.5|2.5|1 serving=300
Spaghetti bolognese|130|7.5|15|4.5|1.5|1 serving=400
Lasagne|140|8|12|7|1.2|1 serving=350
Fish and chips|230|10|23|11|2|1 portion=400
Doner kebab|230|14|17|12|1.5|1 kebab=350
Burrito, chicken|165|9|20|5.5|2.5|1 burrito=350
Sushi, mixed|143|5.5|28|0.8|0.8|1 piece=30;8 pieces=240
Chicken Caesar salad|150|12|5|9|1.2|1 bowl=300
Tomato soup|57|0.8|6.6|3|0.7|Half tin=200
Chicken soup|45|4|4|1.5|0.5|1 bowl=300
Tomato ketchup|101|1.2|24|0.1|0.3|1 tablespoon=17
Pesto|450|5|6|45|2|1 tablespoon=15
Pasta sauce, tomato|50|1.4|7.5|1.5|1.6|Half jar=175
Soy sauce|53|8|5|0|0.8|1 tablespoon=16
Coffee, black|2|0.2|0|0|0|1 mug=250
Latte, semi skimmed|43|3.1|4.2|1.5|0|1 medium=350
Cappuccino, semi skimmed|33|2.4|3.2|1.2|0|1 medium=300
Tea with milk|10|0.6|0.9|0.4|0|1 mug=260
Orange juice|45|0.7|10|0.2|0.2|1 glass=200
Cola|42|0|10.6|0|0|1 can=330
Diet cola|0.4|0|0|0|0|1 can=330
Energy drink|45|0|11|0|0|1 can=250
Sports drink|26|0|6.4|0|0|1 bottle=500
Beer|43|0.5|3.6|0|0|1 pint=568;1 bottle=330
Wine, red|85|0.1|2.6|0|0|1 glass=175
Wine, white|82|0.1|2.6|0|0|1 glass=175
Spirit, 40%|231|0|0|0|0|1 single=25
`

export const FOODS: Food[] = ROWS.trim()
  .split('\n')
  .map((row) => {
    const [name, kcal, p, c, f, fibre, servings] = row.split('|')
    return {
      id: 'b:' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name,
      per100: { kcal: +kcal, p: +p, c: +c, f: +f, fibre: +fibre },
      servings: servings.split(';').map((s) => {
        const at = s.lastIndexOf('=')
        return { label: s.slice(0, at), g: +s.slice(at + 1) }
      }),
      source: 'builtin' as const,
    }
  })
