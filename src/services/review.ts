import { memberConstraints, reviewedFoodNames } from '../domain/foods.ts'
import type { FoodConstraint } from '../domain/foods.ts'
import type { Dish, Member, Space } from '../domain/index.ts'

/** 与 conflict 的阻断条件保持一致：未人工核对，或食材过敏原仍待确认。 */
export function dishReviewIssues(dish: Dish): string[] {
  if (dish.archived) return []
  const issues: string[] = []
  if (!dish.verified) issues.push('配方与过敏原尚未人工核对')
  const unconfirmed = reviewedFoodNames(dish).filter(
    (name) => !(dish.allergenReview || []).includes(name)
  )
  if (unconfirmed.length) issues.push('食材“' + unconfirmed.join('、') + '”的过敏原需要确认')
  return issues
}

export function memberReviewIssues(member: Member): FoodConstraint[] {
  return memberConstraints(member).filter((item) => item.status === 'needs_review')
}

export function reviewSummary(
  space: Pick<Space, 'members' | 'dishes'> & Partial<Pick<Space, 'meals'>>
) {
  const members = space.members
    .map((member) => ({ member, issues: memberReviewIssues(member) }))
    .filter((row) => row.issues.length > 0)
  // 没有禁忌时，未核对配方不会阻止点菜；本餐要求也参与待核对判断。
  const constrained =
    space.members.some((member) => memberConstraints(member).length > 0) ||
    (space.meals || []).some((m) => m.status === 'collecting' && !!m.avoids?.length)
  const candidates = (space.meals || [])
    .filter((m) => m.status === 'collecting' && (constrained || m.avoids?.length))
    .flatMap((m) => m.candidates || [])
  const dishes =
    constrained || candidates.length
      ? [...(constrained ? space.dishes : []), ...candidates]
          .map((dish) => ({ dish, issues: dishReviewIssues(dish) }))
          .filter((row) => row.issues.length > 0)
      : []
  return { members, dishes, total: members.length + dishes.length }
}
