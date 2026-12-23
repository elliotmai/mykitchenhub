// Styles used by more than one page, always loaded in this order.
//
// Each page is its own download, and pages reach these through different
// components. Left to that, their order depended on which page opened first:
// two rules of equal weight could swap places, and the build stops on it (CI
// treats the order warning as an error). General first, the cookbook last,
// because its pages restyle the servings control and the rest.
import '../components/Common/CoverPlaceholder.css';
import '../components/MealPlan/GeneratePlanModal.css';
import '../components/MealPlan/MealPlan.css';
import '../components/MealPlan/Week.css';
import '../components/MealPlan/CookingTimeline.css';
import '../components/Recipes/ScaleControl.css';
import '../components/Recipes/StepNeeds.css';
import '../components/Recipes/RecipePersonal.css';
import '../components/Recipes/CookMode.css';
import '../components/MealPlan/board/WeekBoard.css';
import '../food/Food.css';
import '../cookbook/Cookbook.css';
